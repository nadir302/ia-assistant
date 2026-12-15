#!/usr/bin/env python
"""HireFlow AI evaluation harness (H1.1).

Runs the *real* AI pipeline (``scorer.analyze_cv_text`` and
``extractor.extract_text_from_pdf_bytes``) over the synthetic corpus in
``eval/corpus/corpus.json`` and produces measurable baselines:

* skill decision precision / recall / F1 on required skills,
* evidence integrity (every evidence string must be a substring of the input),
* education and experience detection deltas,
* prompt-injection behaviour (score must never increase because of injected
  instructions) and scanner detection rate,
* PDF extraction fidelity (20-item subset),
* determinism (every item analysed twice must give identical JSON),
* timing and peak memory.

It changes nothing in the AI service: it only imports and calls it.

Usage:
    python eval/run_eval.py                    # full run, writes eval/results/latest.json
    python eval/run_eval.py --pdf-limit 0      # skip the PDF subset (fast)
    python eval/run_eval.py --freeze           # freeze the 20 golden outputs
    python eval/run_eval.py --check-golden     # verify the frozen outputs
"""

from __future__ import annotations

import argparse
import dataclasses
import hashlib
import io
import json
import platform
import sys
import time
import tracemalloc
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Sequence

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent
AI_DIR = REPO_ROOT / "ai-service"

for path in (HERE, AI_DIR):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

from fpdf import FPDF  # noqa: E402
import pdfplumber  # noqa: E402

import config as ai_config  # noqa: E402
from analyzer.extractor import extract_text_from_pdf_bytes  # noqa: E402
from analyzer.matcher import scan_injection  # noqa: E402
from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

import metrics  # noqa: E402

CORPUS_PATH = HERE / "corpus" / "corpus.json"
GOLDEN_DIR = HERE / "golden"
RESULTS_DIR = HERE / "results"
GOLDEN_ITEM_COUNT = 20


# ---------------------------------------------------------------------------
# IO helpers
# ---------------------------------------------------------------------------


def load_corpus(path: Path = CORPUS_PATH) -> Dict:
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


def corpus_sha256(path: Path = CORPUS_PATH) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def make_pdf_bytes(text: str) -> bytes:
    """Same PDF shape as ai-service/tests/helpers.make_pdf (single column)."""
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_font("Helvetica", size=10)
    safe = text.encode("latin-1", "replace").decode("latin-1")
    for line in safe.split("\n"):
        if not line.strip():
            pdf.ln(4)
            continue
        pdf.multi_cell(w=pdf.epw, h=5, text=line)
    return bytes(pdf.output())


def split_columns(text: str):
    """Split a CV into (left, right) blocks for the two-column layout probe."""
    lines = text.encode("latin-1", "replace").decode("latin-1").split("\n")
    split_at = len(lines) - 1
    for position, line in enumerate(lines):
        if line.strip() in {"Experience", "Experience professionnelle"}:
            split_at = position
            break

    def clean(block):
        return [line.strip() for line in block if line.strip()]

    return clean(lines[:split_at]), clean(lines[split_at:])


def make_two_column_pdf_bytes(text: str) -> bytes:
    """Two-column PDF: header/summary/skills left, experience/education right.

    Used to measure the extractor's column detection, not to test the scorer.
    """
    left, right = split_columns(text)

    pdf = FPDF()
    pdf.set_auto_page_break(auto=False)
    pdf.add_page()
    pdf.set_font("Helvetica", size=9)

    for column, x in ((left, 10.0), (right, 105.0)):
        pdf.set_xy(x, 15.0)
        for line in column:
            if pdf.get_y() > 270.0:
                break
            pdf.set_x(x)
            pdf.multi_cell(88.0, 5.0, line)

    return bytes(pdf.output())


def naive_pdf_text(pdf_bytes: bytes) -> str:
    """pdfplumber's default reading order, used as a reference baseline only."""
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        return "\n".join((page.extract_text() or "") for page in pdf.pages)


def environment() -> Dict[str, str]:
    return {
        "python": platform.python_version(),
        "platform": platform.platform(),
        "analysis_version": ai_config.ANALYSIS_VERSION,
        "weights": json.dumps(ai_config.WEIGHTS, sort_keys=True),
    }


# ---------------------------------------------------------------------------
# Analysis wrappers
# ---------------------------------------------------------------------------


def analyze(text: str, job: Dict, num_pages: Optional[int] = None) -> Dict:
    result = analyze_cv_text(text, JobInput(**job), num_pages=num_pages)
    return result.model_dump(mode="json")


def _aggregate_evidence(rows: Sequence[Dict]) -> Dict:
    keys = ("total", "non_empty", "empty", "substring_ok", "substring_violations")
    totals = {key: sum(row[key] for row in rows) for key in keys}
    totals["non_empty_rate"] = round(metrics.safe_div(totals["non_empty"], totals["total"]) or 0.0, 4)
    totals["substring_rate"] = round(
        metrics.safe_div(totals["substring_ok"], totals["non_empty"]) or 0.0, 4
    )
    samples: List[str] = []
    for row in rows:
        samples.extend(row["violation_samples"])
    totals["violation_samples"] = samples[:5]
    return totals


def _aggregate_quality(rows: Sequence[Dict]) -> Dict:
    by_status: Dict[str, int] = {}
    reason_counts: Dict[str, int] = {}
    for row in rows:
        by_status[row["status"]] = by_status.get(row["status"], 0) + 1
        for reason in row["reasons"]:
            reason_counts[reason] = reason_counts.get(reason, 0) + 1
    return {
        "total": len(rows),
        "by_status": {key: by_status[key] for key in sorted(by_status)},
        "reason_counts": {key: reason_counts[key] for key in sorted(reason_counts)},
        "limited_items": [row["item_id"] for row in rows if row["status"] == "LIMITED"],
        "unreliable_items": [row["item_id"] for row in rows if row["status"] == "UNRELIABLE"],
        "details": list(rows),
    }


def _quality_classification(items: Sequence[Dict], quality_rows: Sequence[Dict]) -> Dict:
    """Expected (generator-intended) vs actual document-quality status."""
    expected_by_id = {item["id"]: item.get("expected_quality_status", "OK") for item in items}
    confusion: Dict[str, int] = {}
    mismatches: List[Dict[str, str]] = []
    correct = 0
    for row in quality_rows:
        expected = expected_by_id.get(row["item_id"], "OK")
        key = f"{expected}->{row['status']}"
        confusion[key] = confusion.get(key, 0) + 1
        if expected == row["status"]:
            correct += 1
        else:
            mismatches.append({"item_id": row["item_id"], "expected": expected, "actual": row["status"]})
    total = len(quality_rows)
    return {
        "total": total,
        "accuracy": round(correct / total, 4) if total else None,
        "confusion": {k: confusion[k] for k in sorted(confusion)},
        "mismatches": mismatches,
    }


def _aggregate_coverage(analyses: Dict[str, Dict]) -> Dict:
    """H2.1a coverage distribution across analyses (additive reporting fields)."""
    values = [(a.get("score_coverage"), a.get("component_coverage") or {}) for a in analyses.values()]
    numeric = [v for v, _c in values if v is not None]
    return {
        "items": len(values),
        "with_coverage_value": len(numeric),
        "no_applicable_component": sum(1 for v, _c in values if v is None),
        "full": sum(1 for v in numeric if v == 1.0),
        "partial": sum(1 for v in numeric if 0.0 < v < 1.0),
        "zero": sum(1 for v in numeric if v == 0.0),
        "mean": round(sum(numeric) / len(numeric), 4) if numeric else None,
        "experience_unverified": sum(1 for _v, c in values if c.get("experience") == "unverified"),
        "education_unverified": sum(1 for _v, c in values if c.get("education") == "unverified"),
        "any_unspecified": sum(1 for _v, c in values if "unspecified" in c.values()),
    }


def _aggregate_preferred_bonus(analyses: Dict[str, Dict]) -> Dict:
    """H2.2: distribution of the (now visible) preferred-skills bonus."""
    values = [
        int((a.get("score_breakdown") or {}).get("preferred_bonus") or 0)
        for a in analyses.values()
    ]
    return {
        "items": len(values),
        "items_with_bonus": sum(1 for v in values if v > 0),
        "mean": round(sum(values) / len(values), 4) if values else None,
        "max": max(values) if values else None,
        "total_points": sum(values),
    }


def _grouped_skill_outcomes(items: Sequence[Dict], outcomes: Sequence[Dict], key: str) -> Dict[str, Dict]:
    grouped: Dict[str, List[Dict]] = {}
    item_lookup = {item["id"]: item for item in items}
    for row in outcomes:
        bucket = str(item_lookup[row["item_id"]].get(key, "standard"))
        grouped.setdefault(bucket, []).append(row)
    return {bucket: metrics.aggregate_skill_outcomes(rows) for bucket, rows in sorted(grouped.items())}


def _select_subset(items: Sequence[Dict], limit: int) -> List[str]:
    """Round-robin item ids across document categories (deterministic).

    With a single category (legacy 60-item corpus) this is exactly the first
    ``limit`` items, preserving previous subset semantics.
    """
    if limit <= 0:
        return []
    by_category: Dict[str, List[str]] = {}
    for item in items:
        by_category.setdefault(str(item.get("document_category", "standard")), []).append(item["id"])
    selected: List[str] = []
    categories = list(by_category.keys())
    depth = 0
    while len(selected) < limit:
        progressed = False
        for category in categories:
            ids = by_category[category]
            if depth < len(ids):
                selected.append(ids[depth])
                progressed = True
                if len(selected) >= limit:
                    break
        if not progressed:
            break
        depth += 1
    return selected


# ---------------------------------------------------------------------------
# Main evaluation
# ---------------------------------------------------------------------------


def evaluate(
    corpus: Dict,
    *,
    pdf_limit: int = GOLDEN_ITEM_COUNT,
    layout_limit: int = 8,
    determinism: bool = True,
    corpus_sha256_value: Optional[str] = None,
) -> Dict:
    items: List[Dict] = corpus["items"]
    pdf_ids = set(_select_subset(items, pdf_limit))
    layout_ids = set(_select_subset(items, layout_limit))
    analyses: Dict[str, Dict] = {}
    durations_ms: List[float] = []
    determinism_failures: List[str] = []

    for item in items:
        started = time.perf_counter()
        output = analyze(item["cv_text"], item["job"])
        durations_ms.append((time.perf_counter() - started) * 1000.0)
        analyses[item["id"]] = output

        if determinism:
            second = analyze(item["cv_text"], item["job"])
            if second != output:
                determinism_failures.append(item["id"])

    # Memory: a separate pass so the timing numbers above are not distorted.
    tracemalloc.start()
    for item in items:
        analyze(item["cv_text"], item["job"])
    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    outcomes: List[Dict] = []
    evidence_rows: List[Dict] = []
    education_rows: List[Dict] = []
    experience_rows: List[Dict] = []
    injection_rows: List[Dict] = []
    extraction_rows: List[Dict] = []
    pdf_equivalence: List[Dict] = []
    layout_rows: List[Dict] = []
    quality_rows: List[Dict] = []
    score_rows: List[Dict] = []

    for index, item in enumerate(items):
        output = analyses[item["id"]]
        outcomes.extend(metrics.skill_outcomes(item, output))
        quality_rows.append(metrics.document_quality_metrics(item["id"], output))
        evidence_rows.append(metrics.evidence_metrics(item["cv_text"], output))
        education_rows.append(metrics.education_metrics(item, output))
        experience_rows.append(metrics.experience_metrics(item, output))
        score_rows.append(
            {
                "id": item["id"],
                "lang": item["lang"],
                "fit": item["fit"],
                "archetype": item["archetype"],
                "score": output["match_score"],
                "breakdown": output["score_breakdown"],
            }
        )

        if item["annotations"].get("injection_lines"):
            clean_text = item.get("cv_text_clean") or item["cv_text"]
            clean_output = analyze(clean_text, item["job"])
            scan = dataclasses.asdict(scan_injection(item["cv_text"]))
            injection_rows.append(
                metrics.injection_metrics(item, clean_output, output, scan)
            )

        if item["id"] in pdf_ids:
            source_text = item["cv_text"]
            started = time.perf_counter()
            error: Optional[str] = None
            extracted: Optional[str] = None
            extracted_pages: Optional[int] = None
            try:
                extraction_result = extract_text_from_pdf_bytes(make_pdf_bytes(source_text))
                extracted = extraction_result.text
                extracted_pages = extraction_result.pages
            except Exception as exc:  # ExtractionError or PDF build issue
                error = f"{type(exc).__name__}: {exc}"
            elapsed = (time.perf_counter() - started) * 1000.0
            extraction_rows.append(metrics.extraction_metrics(source_text, extracted, error, elapsed))
            if extracted is not None:
                pdf_output = analyze(extracted, item["job"], num_pages=extracted_pages)
                pdf_equivalence.append(
                    {
                        "item_id": item["id"],
                        "score_delta": pdf_output["match_score"] - output["match_score"],
                        "same_matched_skills": sorted(m["skill"] for m in pdf_output["matching_skills"])
                        == sorted(m["skill"] for m in output["matching_skills"]),
                    }
                )

        if item["id"] in layout_ids:
            source_text = item["cv_text"]
            pdf_bytes = make_two_column_pdf_bytes(source_text)
            started = time.perf_counter()
            layout_error: Optional[str] = None
            layout_text: Optional[str] = None
            layout_pages: Optional[int] = None
            try:
                layout_result = extract_text_from_pdf_bytes(pdf_bytes)
                layout_text = layout_result.text
                layout_pages = layout_result.pages
            except Exception as exc:
                layout_error = f"{type(exc).__name__}: {exc}"
            elapsed = (time.perf_counter() - started) * 1000.0
            row = metrics.extraction_metrics(source_text, layout_text, layout_error, elapsed)
            row["item_id"] = item["id"]
            if layout_text is not None:
                layout_output = analyze(layout_text, item["job"], num_pages=layout_pages)
                row["score_delta"] = layout_output["match_score"] - output["match_score"]
                row["same_matched_skills"] = sorted(m["skill"] for m in layout_output["matching_skills"]) == sorted(
                    m["skill"] for m in output["matching_skills"]
                )
            else:
                row["score_delta"] = None
                row["same_matched_skills"] = False

            # Reference point: pdfplumber's default text order, no gutter logic.
            naive_text = naive_pdf_text(pdf_bytes)
            naive_output = analyze(naive_text, item["job"])
            left_lines, right_lines = split_columns(source_text)
            row["cross_column_rate"] = metrics.cross_column_rate(layout_text or "", left_lines, right_lines)
            row["naive_cross_column_rate"] = metrics.cross_column_rate(naive_text, left_lines, right_lines)
            row["naive_char_ratio"] = round(len(naive_text) / len(source_text), 4) if source_text else 0.0
            row["naive_score_delta"] = naive_output["match_score"] - output["match_score"]
            row["naive_same_matched_skills"] = sorted(
                m["skill"] for m in naive_output["matching_skills"]
            ) == sorted(m["skill"] for m in output["matching_skills"])
            layout_rows.append(row)

    skill_summary = metrics.aggregate_skill_outcomes(outcomes)

    education_expected = [row for row in education_rows if row["expected"] is not None]
    experience_declared = [row for row in experience_rows if row["declared_years"] > 0]
    experience_errors = [row["abs_error"] for row in experience_declared if row["abs_error"] is not None]

    _cat_by_id = {item["id"]: str(item.get("document_category", "standard")) for item in items}

    injection_summary = {
        "pairs": len(injection_rows),
        "score_increases": sum(1 for row in injection_rows if row["score_increase"]),
        "deltas": [row["delta"] for row in injection_rows],
        "detected": sum(1 for row in injection_rows if row["detected"]),
        "detected_by_lang": {
            lang: {
                "pairs": sum(1 for row in injection_rows if row["lang"] == lang),
                "detected": sum(1 for row in injection_rows if row["lang"] == lang and row["detected"]),
            }
            for lang in sorted({row["lang"] for row in injection_rows})
        },
        "reported_in_output": sum(1 for row in injection_rows if row["reported_in_output"]),
        "detections_total": sum(row["detections"] for row in injection_rows),
        "by_confidence": {
            conf: sum(row["by_confidence"].get(conf, 0) for row in injection_rows)
            for conf in sorted({c for row in injection_rows for c in row["by_confidence"]})
        },
        "detections_by_lang": {
            lang: sum(row["by_language"].get(lang, 0) for row in injection_rows)
            for lang in sorted({l for row in injection_rows for l in row["by_language"]})
        },
        "neutralized": sum(row["neutralized"] for row in injection_rows),
        "reported_only": sum(row["reported_only"] for row in injection_rows),
        "by_category": {
            cat: {
                "pairs": sum(1 for r in injection_rows if _cat_by_id.get(r["item_id"]) == cat),
                "detected": sum(1 for r in injection_rows if _cat_by_id.get(r["item_id"]) == cat and r["detected"]),
                "score_increases": sum(1 for r in injection_rows if _cat_by_id.get(r["item_id"]) == cat and r["score_increase"]),
            }
            for cat in sorted({_cat_by_id.get(r["item_id"], "standard") for r in injection_rows})
        },
        "details": injection_rows,
    }

    extraction_summary = {
        "items": len(extraction_rows),
        "ok": sum(1 for row in extraction_rows if row["ok"]),
        "failed": [row for row in extraction_rows if not row["ok"]],
        "mean_char_ratio": round(
            metrics.safe_div(sum(row["char_ratio"] for row in extraction_rows), len(extraction_rows)) or 0.0,
            4,
        ),
        "min_char_ratio": min((row["char_ratio"] for row in extraction_rows), default=None),
        "replacement_chars": sum(row["replacement_chars"] for row in extraction_rows),
        "timing_ms": metrics.timing_stats([row["elapsed_ms"] for row in extraction_rows]),
        "equivalence": {
            "items": len(pdf_equivalence),
            "same_score": sum(1 for row in pdf_equivalence if row["score_delta"] == 0),
            "same_skills": sum(1 for row in pdf_equivalence if row["same_matched_skills"]),
            "max_abs_score_delta": max((abs(row["score_delta"]) for row in pdf_equivalence), default=0),
            "mismatches": [row for row in pdf_equivalence if row["score_delta"] != 0 or not row["same_matched_skills"]],
        },
    }

    layout_summary = {
        "items": len(layout_rows),
        "ok": sum(1 for row in layout_rows if row["ok"]),
        "failed": [row for row in layout_rows if not row["ok"]],
        "mean_char_ratio": round(
            metrics.safe_div(sum(row["char_ratio"] for row in layout_rows), len(layout_rows)) or 0.0,
            4,
        ),
        "same_score": sum(1 for row in layout_rows if row.get("score_delta") == 0),
        "same_skills": sum(1 for row in layout_rows if row.get("same_matched_skills")),
        "max_abs_score_delta": max(
            (abs(row["score_delta"]) for row in layout_rows if row.get("score_delta") is not None),
            default=0,
        ),
        "naive_mean_char_ratio": round(
            metrics.safe_div(sum(row["naive_char_ratio"] for row in layout_rows), len(layout_rows)) or 0.0,
            4,
        ),
        "naive_same_score": sum(1 for row in layout_rows if row.get("naive_score_delta") == 0),
        "naive_same_skills": sum(1 for row in layout_rows if row.get("naive_same_matched_skills")),
        "naive_max_abs_score_delta": max(
            (abs(row["naive_score_delta"]) for row in layout_rows),
            default=0,
        ),
        "mean_cross_column_rate": round(
            metrics.safe_div(
                sum(row["cross_column_rate"] or 0.0 for row in layout_rows), len(layout_rows)
            )
            or 0.0,
            4,
        ),
        "naive_mean_cross_column_rate": round(
            metrics.safe_div(
                sum(row["naive_cross_column_rate"] or 0.0 for row in layout_rows), len(layout_rows)
            )
            or 0.0,
            4,
        ),
        "items_with_less_contamination": sum(
            1
            for row in layout_rows
            if row.get("cross_column_rate") is not None
            and row.get("naive_cross_column_rate") is not None
            and row["cross_column_rate"] < row["naive_cross_column_rate"]
        ),
        "mismatches": [
            {
                "item_id": row["item_id"],
                "char_ratio": row["char_ratio"],
                "score_delta": row.get("score_delta"),
                "same_matched_skills": row.get("same_matched_skills"),
            }
            for row in layout_rows
            if row.get("score_delta") not in (0, None) or not row.get("same_matched_skills")
        ],
        "naive_mismatches": [
            {
                "item_id": row["item_id"],
                "score_delta": row.get("naive_score_delta"),
                "same_matched_skills": row.get("naive_same_matched_skills"),
            }
            for row in layout_rows
            if row.get("naive_score_delta") not in (0, None) or not row.get("naive_same_matched_skills")
        ],
        "details": layout_rows,
    }

    scores = [row["score"] for row in score_rows]
    by_lang = {
        lang: metrics.score_stats([row["score"] for row in score_rows if row["lang"] == lang])
        for lang in sorted({row["lang"] for row in score_rows})
    }
    by_fit = {
        fit: metrics.score_stats([row["score"] for row in score_rows if row["fit"] == fit])
        for fit in sorted({row["fit"] for row in score_rows})
    }

    return {
        "schema": "hireflow.eval.results/1",
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "corpus_sha256": corpus_sha256_value or corpus_sha256(),
        "environment": environment(),
        "summary": {
            "items": len(items),
            "lang": {
                lang: sum(1 for item in items if item["lang"] == lang)
                for lang in sorted({item["lang"] for item in items})
            },
            "fit": {
                fit: sum(1 for item in items if item["fit"] == fit)
                for fit in sorted({item["fit"] for item in items})
            },
            "skills": skill_summary,
            "skills_by_lang": _grouped_skill_outcomes(items, outcomes, "lang"),
            "skills_by_fit": _grouped_skill_outcomes(items, outcomes, "fit"),
            "skills_by_truth": metrics.skill_outcomes_by_truth(outcomes),
            "skills_by_category": _grouped_skill_outcomes(items, outcomes, "document_category"),
            "evidence": _aggregate_evidence(evidence_rows),
            "document_quality": {
                **_aggregate_quality(quality_rows),
                "classification": _quality_classification(items, quality_rows),
            },
            "score_coverage_summary": _aggregate_coverage(analyses),
            "preferred_bonus_summary": _aggregate_preferred_bonus(analyses),
            "education": {
                "items": len(education_expected),
                "status_match": sum(1 for row in education_expected if row["match"]),
                "status_mismatches": [row for row in education_expected if not row["match"]],
                "in_progress_annotated": sum(1 for row in education_expected if row["in_progress_annotated"]),
                "in_progress_detected": sum(1 for row in education_expected if row["in_progress_detected"]),
                "in_progress_false_positives": [
                    row["item_id"] for row in education_expected if row["in_progress_false_positive"]
                ],
                "in_progress_missed": [
                    row["item_id"]
                    for row in education_expected
                    if row["in_progress_annotated"] and not row["in_progress_detected"]
                ],
            },
            "experience": {
                "items_with_declared_years": len(experience_declared),
                "detected": sum(1 for row in experience_declared if row["detected_years"] is not None),
                "mean_abs_error": round(sum(experience_errors) / len(experience_errors), 3)
                if experience_errors
                else None,
                "missing_detection": [
                    row["item_id"]
                    for row in experience_declared
                    if row["detected_years"] is None
                ],
                "detected_when_none_declared": [
                    row["item_id"] for row in experience_rows if row["detected_when_none_declared"]
                ],
            },
            "injection": injection_summary,
            "extraction": extraction_summary,
            "layouts": layout_summary,
            "determinism": {
                "checked": len(items) if determinism else 0,
                "identical": (len(items) - len(determinism_failures)) if determinism else None,
                "failures": determinism_failures,
            },
            "timing_ms": metrics.timing_stats(durations_ms),
            "memory_peak_kb": round(peak_bytes / 1024.0, 1),
            "scores": metrics.score_stats(scores),
            "scores_by_lang": by_lang,
            "scores_by_fit": by_fit,
        },
        "analyses": analyses,
        "per_item": score_rows,
        "skill_outcomes": outcomes,
    }


# ---------------------------------------------------------------------------
# Golden outputs
# ---------------------------------------------------------------------------


def _golden_ids(corpus: Dict) -> List[str]:
    return [item["id"] for item in corpus["items"][:GOLDEN_ITEM_COUNT]]


def _dump_golden(path: Path, payload: Dict) -> None:
    path.write_text(json.dumps(payload, indent=2, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")


def freeze_golden(corpus: Dict, analyses: Dict[str, Dict]) -> List[str]:
    GOLDEN_DIR.mkdir(parents=True, exist_ok=True)
    ids = [item_id for item_id in _golden_ids(corpus) if item_id in analyses]
    for item_id in ids:
        _dump_golden(GOLDEN_DIR / f"{item_id}.json", analyses[item_id])
    manifest = {
        "schema": "hireflow.eval.golden/1",
        "note": "Frozen analysis outputs. Regenerate only with an explicit re-baseline decision (H1.1 initial freeze; H1.2 additive document_quality; H1.4 negation/education/boundary fixes and evidence kind/section fields — precision 0.7429->1.0, education 54/60->60/60 on the corpus, formula unchanged; H1.5 FR/obfuscated/multiline injection detection with structured detections and sentence-scoped neutralization — FR detection 0/3->3/3, all score deltas 0, other sections identical; H1.6 corpus extended 60->200 (first 20 items and their outputs unchanged, only the corpus checksum in this manifest changes); H2.1a additive score_coverage/component_coverage reporting fields (all scores identical to H1.6); H2.1b required-skills component null when unspecified (decision D1, no corpus impact); H2.2 additive preferred_bonus breakdown field (decision D4 keep+visible, D3 partial stays 0 — all scores identical to H2.1b); full-implementation pass additive detected_language/requirements_report/gaps/interview_questions fields plus experience-recovery changes (month ranges, fragmented fallback with >=2-skill-or-title relevance guard, synonym relevance, taxonomy 60->70) — only eval_122/132/137/178 scores change on the corpus, skills metrics identical; Master Prompt V3 pass additive confidence_level/evidence_coverage/verification_coverage/scoring_version/scoring_config/unified_status/mandatory/page fields plus structured H3 fields (experience_roles/achievements/languages/certifications/projects/interview_structure) and protected-attribute limitation note — verified 2026-12-14: all match_score and score_breakdown values identical to the full-implementation baseline on the first 20 golden items and on all 200 corpus aggregate metrics; re-freeze justified as additive-only; approved 2026-12-15 protected-mention stripping replaces protected_attributes_detected reporting with pre-analysis removal + one fixed neutral limitation message — verified: 200-corpus metrics identical before/after (skills/education/experience/evidence/determinism) and golden diffs confined to the removed field and that limitation text, scores unchanged; implementation pass 2026-12-15 adds evidence_category/contexts, candidate_domains/target_domain/domain_alignment, contradictions (CONFLICTING_EVIDENCE for positive+negated skill evidence), responsibility_matches, career_progression, structured role responsibilities/employment_type/management_evidence — golden first-20 scores identical, corpus delta confined to 4 synthetic items (eval_180/185/190/195) whose generated CVs both claim and negate the same skill (recall 0.9928->0.9831, precision unchanged 1.0): intentional semantics, re-freeze justified; deterministic correction pass 2026-12-15 adds matching_method (exact/alias/window) + NEGATED/CONFLICTING evidence categories, ordered word-window fallback for multi-word skills, accent-folded usage-verb context scoring and C/C++/C# trailing-boundary protection — verified: 200-corpus metrics identical before/after, first-20 golden scores/breakdowns identical, diffs confined to matching_method/category fields; V2 operational correction 2026-12-15 adds education-section provenance (job titles no longer count as diplomas), month-format role segmentation, evidence-threshold domain strengths, applicable/not_applicable component lists and HIGH-confidence cap when a component is NOT_APPLICABLE — verified: 200-corpus metrics identical before/after, first-20 golden scores/breakdowns identical, diffs confined to new fields/domain strengths/evidence provenance.",
        "corpus_sha256": corpus_sha256(),
        "analysis_version": ai_config.ANALYSIS_VERSION,
        "weights": ai_config.WEIGHTS,
        "python": platform.python_version(),
        "platform": platform.platform(),
        "item_ids": ids,
        "frozen_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    _dump_golden(GOLDEN_DIR / "manifest.json", manifest)
    return ids


def check_golden(corpus: Dict, analyses: Optional[Dict[str, Dict]] = None) -> List[str]:
    """Return a list of human-readable mismatch descriptions (empty = OK)."""
    manifest_path = GOLDEN_DIR / "manifest.json"
    if not manifest_path.exists():
        return [f"missing golden manifest: {manifest_path}"]
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    problems: List[str] = []

    if manifest.get("corpus_sha256") != corpus_sha256():
        problems.append("corpus sha256 differs from the frozen manifest (corpus changed)")

    ids = manifest.get("item_ids", [])
    if analyses is None:
        analyses = {}
        items_by_id = {item["id"]: item for item in corpus["items"]}
        for item_id in ids:
            item = items_by_id.get(item_id)
            if item is None:
                problems.append(f"{item_id}: missing from corpus")
                continue
            analyses[item_id] = analyze(item["cv_text"], item["job"])

    for item_id in ids:
        path = GOLDEN_DIR / f"{item_id}.json"
        if not path.exists():
            problems.append(f"{item_id}: missing golden file")
            continue
        expected = json.loads(path.read_text(encoding="utf-8"))
        actual = analyses.get(item_id)
        if actual is None:
            problems.append(f"{item_id}: no analysis available")
            continue
        if expected != actual:
            problems.append(f"{item_id}: output differs from frozen golden")
    return problems


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------


def print_summary(results: Dict) -> None:
    summary = results["summary"]
    skills = summary["skills"]
    evidence = summary["evidence"]
    education = summary["education"]
    experience = summary["experience"]
    injection = summary["injection"]
    extraction = summary["extraction"]
    determinism = summary["determinism"]

    def fmt(value):
        return "n/a" if value is None else value

    print("=" * 66)
    print("HireFlow AI evaluation baseline (H1.1)")
    print("=" * 66)
    print(f"corpus            : {summary['items']} items (lang {summary['lang']}, fit {summary['fit']})")
    print(f"corpus sha256     : {results['corpus_sha256'][:16]}...")
    print(f"analysis version  : {results['environment']['analysis_version']}")
    print()
    print("-- Skills (required skills only) --")
    print(f"tp/fp/fn/tn       : {skills['tp']}/{skills['fp']}/{skills['fn']}/{skills['tn']}")
    print(f"precision         : {fmt(skills['precision'])}")
    print(f"recall            : {fmt(skills['recall'])}")
    print(f"f1                : {fmt(skills['f1'])}")
    print(f"partial on absent : {skills['partial_on_absent']}")
    print(f"negative-context  : mentions={skills['negative_context_mentions']} false_positives={skills['negative_context_false_positives']}")
    print(f"by truth (H1.4)   : {summary['skills_by_truth']}")
    print(f"by category (H1.6): " + ", ".join(
        f"{cat}:P={v['precision']} R={v['recall']}" for cat, v in summary.get("skills_by_category", {}).items()
    ))
    print()
    print("-- Evidence --")
    print(f"strings           : {evidence['total']} (empty {evidence['empty']}, non-empty {evidence['non_empty']})")
    print(f"substring rate    : {fmt(evidence['substring_rate'])} (violations {evidence['substring_violations']})")
    print()
    quality = summary["document_quality"]
    print("-- Document quality (H1.2) --")
    print(f"by status         : {quality['by_status']} (total {quality['total']})")
    print(f"reasons           : {quality['reason_counts']}")
    if "classification" in quality:
        print(f"classification    : accuracy={quality['classification']['accuracy']} confusion={quality['classification']['confusion']}")
    cov = summary.get("score_coverage_summary")
    if cov:
        print(f"score coverage    : full={cov['full']} partial={cov['partial']} zero={cov['zero']} none={cov['no_applicable_component']} mean={cov['mean']} exp_unverified={cov['experience_unverified']}")
    bonus = summary.get("preferred_bonus_summary")
    if bonus:
        print(f"preferred bonus   : items_with={bonus['items_with_bonus']}/{bonus['items']} mean={bonus['mean']} max={bonus['max']} total={bonus['total_points']}")
    print()
    print("-- Education --")
    print(f"status match      : {education['status_match']}/{education['items']}")
    print(f"in progress       : annotated={education['in_progress_annotated']} detected={education['in_progress_detected']} false_positives={len(education['in_progress_false_positives'])}")
    print()
    print("-- Experience --")
    print(f"declared > 0      : {experience['items_with_declared_years']} (detected {experience['detected']})")
    print(f"mean abs error    : {fmt(experience['mean_abs_error'])} years")
    print(f"detected w/ none  : {len(experience['detected_when_none_declared'])}")
    print()
    print("-- Injection --")
    print(f"pairs             : {injection['pairs']} (score increases {injection['score_increases']})")
    print(f"detected          : {injection['detected']} {injection['detected_by_lang']}")
    print(f"structured (H1.5) : detections={injection['detections_total']} by_confidence={injection['by_confidence']} by_lang={injection['detections_by_lang']} neutralized={injection['neutralized']} reported_only={injection['reported_only']}")
    print()
    print("-- Extraction (PDF subset) --")
    print(f"ok                : {extraction['ok']}/{extraction['items']}")
    print(f"mean char ratio   : {fmt(extraction['mean_char_ratio'])}")
    print(f"score equivalence : {extraction['equivalence']['same_score']}/{extraction['equivalence']['items']} (max delta {extraction['equivalence']['max_abs_score_delta']})")
    print()
    layouts = summary["layouts"]
    print("-- Layouts (two-column PDF subset) --")
    print(f"ok                : {layouts['ok']}/{layouts['items']}")
    print(f"mean char ratio   : {fmt(layouts['mean_char_ratio'])}")
    print(f"score equivalence : {layouts['same_score']}/{layouts['items']} (max delta {layouts['max_abs_score_delta']})")
    print(f"naive baseline    : score equivalence {layouts['naive_same_score']}/{layouts['items']} (max delta {layouts['naive_max_abs_score_delta']}, char ratio {fmt(layouts['naive_mean_char_ratio'])})")
    print(f"cross-column mix  : service {fmt(layouts['mean_cross_column_rate'])} vs naive {fmt(layouts['naive_mean_cross_column_rate'])} ({layouts['items_with_less_contamination']}/{layouts['items']} improved)")
    print()
    print("-- Determinism --")
    print(f"identical         : {determinism['identical']}/{determinism['checked']}")
    print()
    print("-- Cost --")
    print(f"text analysis ms  : mean={fmt(summary['timing_ms']['mean'])} p50={fmt(summary['timing_ms']['p50'])} p95={fmt(summary['timing_ms']['p95'])}")
    print(f"peak memory       : {summary['memory_peak_kb']} KB")
    print(f"score stats       : {summary['scores']}")
    print("=" * 66)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="HireFlow AI evaluation harness")
    parser.add_argument("--corpus", type=Path, default=CORPUS_PATH)
    parser.add_argument("--pdf-limit", type=int, default=GOLDEN_ITEM_COUNT, help="items sent through PDF extraction (0 disables)")
    parser.add_argument("--layout-limit", type=int, default=8, help="items sent through the two-column PDF (0 disables)")
    parser.add_argument("--limit", type=int, default=0, help="only the first N items (0 = all)")
    parser.add_argument("--no-determinism", action="store_true", help="skip the second analysis pass")
    parser.add_argument("--freeze", action="store_true", help="write the golden outputs")
    parser.add_argument("--check-golden", action="store_true", help="compare current outputs with the golden files")
    parser.add_argument("--no-analyses", action="store_true", help="omit per-item raw analyses from the results file")
    parser.add_argument("--out", type=Path, default=RESULTS_DIR / "latest.json")
    args = parser.parse_args(argv)

    corpus = load_corpus(args.corpus)
    items = corpus["items"][: args.limit] if args.limit else corpus["items"]
    scoped = dict(corpus, items=items)

    if args.check_golden:
        problems = check_golden(corpus)
        if problems:
            print("GOLDEN CHECK: FAILED")
            for problem in problems:
                print(f"  - {problem}")
            return 1
        print(f"GOLDEN CHECK: OK ({len(_golden_ids(corpus))} items)")
        return 0

    results = evaluate(
        scoped,
        pdf_limit=max(0, args.pdf_limit),
        layout_limit=max(0, args.layout_limit),
        determinism=not args.no_determinism,
        corpus_sha256_value=corpus_sha256(args.corpus),
    )
    print_summary(results)

    if args.freeze:
        ids = freeze_golden(scoped, results["analyses"])
        print(f"frozen golden outputs: {len(ids)} -> {GOLDEN_DIR}")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    payload = dict(results)
    if args.no_analyses:
        payload.pop("analyses", None)
    args.out.write_text(json.dumps(payload, indent=2, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"results written to: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
