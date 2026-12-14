"""Pure metric helpers for the HireFlow AI evaluation harness.

Everything here takes plain dicts (an ``AnalysisResult`` already serialised
with ``model_dump(mode="json")`` and one corpus item). No AI-service import is
required, so these functions are unit-testable in isolation.

Terminology
-----------
``truth``
    What the deterministic corpus generator wrote into the CV text:
    ``present`` (positive context), ``absent`` (not written at all) or
    ``negative_context`` (written only inside an explicit negative sentence).
``predicted``
    What the engine reported for a required skill: ``matched`` (listed in
    ``matching_skills``), ``partial`` (listed in ``partial_matches``) or
    ``unverified``.
"""

from __future__ import annotations

import re
from statistics import mean, median
from typing import Dict, List, Optional, Sequence

# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------


def safe_div(num: float, den: float) -> Optional[float]:
    """Return num/den, or None when den == 0 (never invent a value)."""
    return None if den == 0 else num / den


def percentile(values: Sequence[float], pct: float) -> Optional[float]:
    """Nearest-rank percentile. Returns None for an empty input."""
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    rank = max(0, min(len(ordered) - 1, int(round((pct / 100.0) * (len(ordered) - 1)))))
    return ordered[rank]


def score_stats(scores: Sequence[int]) -> Dict[str, Optional[float]]:
    if not scores:
        return {"count": 0, "mean": None, "median": None, "min": None, "max": None, "p95": None}
    return {
        "count": len(scores),
        "mean": round(mean(scores), 2),
        "median": median(scores),
        "min": min(scores),
        "max": max(scores),
        "p95": percentile([float(s) for s in scores], 95),
    }


# ---------------------------------------------------------------------------
# Skill decisions
# ---------------------------------------------------------------------------


def skill_outcomes(item: Dict, analysis: Dict) -> List[Dict]:
    """One outcome row per *required* skill of the job."""
    annotations = item["annotations"]
    present = set(annotations.get("required_present", []))
    negative = set(annotations.get("required_negative_context", []))

    matched = {m["skill"] for m in analysis.get("matching_skills", [])}
    partial = {p["requirement"] for p in analysis.get("partial_matches", [])}
    confidence = {m["skill"]: m.get("confidence") for m in analysis.get("matching_skills", [])}

    rows = []
    for skill in item["job"].get("required_skills", []):
        if skill in matched:
            predicted = "matched"
        elif skill in partial:
            predicted = "partial"
        else:
            predicted = "unverified"

        if skill in present:
            truth = "present"
        elif skill in negative:
            truth = "negative_context"
        else:
            truth = "absent"

        rows.append(
            {
                "item_id": item["id"],
                "skill": skill,
                "truth": truth,
                "predicted": predicted,
                "confidence": confidence.get(skill),
            }
        )
    return rows


def skill_outcomes_by_truth(outcomes: Sequence[Dict]) -> Dict:
    """Decision rates per annotation category (present / negative_context / absent).

    This is the H1.4 category view: ``matched_rate`` on ``present`` is the
    category recall, on ``negative_context``/``absent`` it is a false-positive
    rate. ``partial`` outcomes (related skill found) are never counted as matched.
    """
    grouped: Dict[str, Dict] = {}
    for row in outcomes:
        bucket = grouped.setdefault(
            row["truth"], {"total": 0, "matched": 0, "partial": 0, "unverified": 0}
        )
        bucket["total"] += 1
        bucket[row["predicted"]] = bucket.get(row["predicted"], 0) + 1
    for bucket in grouped.values():
        bucket["matched_rate"] = round(safe_div(bucket["matched"], bucket["total"]) or 0.0, 4)
    return {key: grouped[key] for key in sorted(grouped)}


def aggregate_skill_outcomes(outcomes: Sequence[Dict]) -> Dict:
    tp = fp = fn = tn = 0
    partial_on_absent = 0
    negative_mentions = 0
    negative_false_positives = 0

    for row in outcomes:
        truth_present = row["truth"] == "present"
        predicted_present = row["predicted"] == "matched"

        if truth_present and predicted_present:
            tp += 1
        elif truth_present and not predicted_present:
            fn += 1
        elif not truth_present and predicted_present:
            fp += 1
        else:
            tn += 1

        if row["truth"] != "present" and row["predicted"] == "partial":
            partial_on_absent += 1
        if row["truth"] == "negative_context":
            negative_mentions += 1
            if predicted_present:
                negative_false_positives += 1

    precision = safe_div(tp, tp + fp)
    recall = safe_div(tp, tp + fn)
    f1 = None
    if precision is not None and recall is not None and (precision + recall) > 0:
        f1 = 2 * precision * recall / (precision + recall)

    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": None if precision is None else round(precision, 4),
        "recall": None if recall is None else round(recall, 4),
        "f1": None if f1 is None else round(f1, 4),
        "partial_on_absent": partial_on_absent,
        "negative_context_mentions": negative_mentions,
        "negative_context_false_positives": negative_false_positives,
    }


# ---------------------------------------------------------------------------
# Evidence
# ---------------------------------------------------------------------------


def evidence_metrics(raw_text: str, analysis: Dict) -> Dict:
    """Check that every evidence string is a real substring of the input text."""
    items: List[Dict] = []
    for match in analysis.get("matching_skills", []):
        items.append({"origin": "matching_skill", "text": match.get("evidence") or ""})
    for ev in analysis.get("evidence", []):
        items.append({"origin": "evidence_list", "text": ev.get("text") or ""})

    non_empty = [e for e in items if e["text"].strip()]
    substring_violations = [
        e
        for e in non_empty
        if e["text"] not in raw_text
    ]

    return {
        "total": len(items),
        "non_empty": len(non_empty),
        "empty": len(items) - len(non_empty),
        "non_empty_rate": round(safe_div(len(non_empty), len(items)) or 0.0, 4),
        "substring_ok": len(non_empty) - len(substring_violations),
        "substring_violations": len(substring_violations),
        "substring_rate": round(safe_div(len(non_empty) - len(substring_violations), len(non_empty)) or 0.0, 4),
        "violation_samples": [v["text"][:80] for v in substring_violations[:5]],
    }


# ---------------------------------------------------------------------------
# Education / experience
# ---------------------------------------------------------------------------


def education_metrics(item: Dict, analysis: Dict) -> Dict:
    annotations = item["annotations"]
    entries = [
        e
        for e in analysis.get("education_analysis", [])
        if (e.get("requirement") or "").strip().lower() != "not specified"
    ]
    actual = entries[0]["status"] if entries else None
    note = entries[0].get("note", "") if entries else ""
    # Only a partial verdict can be an in-progress detection; planned notes
    # legitimately contain the words "not completed or in progress".
    in_progress_detected = actual == "partial" and (
        "in progress" in note.lower() or "en cours" in note.lower()
    )
    expected = annotations.get("education_expected")
    return {
        "item_id": item["id"],
        "expected": expected,
        "actual": actual,
        "match": expected == actual,
        "in_progress_annotated": bool(annotations.get("education_in_progress")),
        "in_progress_detected": in_progress_detected,
        "in_progress_false_positive": in_progress_detected and not bool(annotations.get("education_in_progress")),
    }


def experience_metrics(item: Dict, analysis: Dict) -> Dict:
    annotations = item["annotations"]
    detected: Optional[float] = None
    status: Optional[str] = None
    for entry in analysis.get("experience_analysis", []):
        if entry.get("detected_years") is not None:
            detected = float(entry["detected_years"])
            status = entry.get("status")
            break
    if detected is None and analysis.get("experience_analysis"):
        status = analysis["experience_analysis"][0].get("status")

    declared = float(annotations.get("declared_relevant_years") or 0)
    return {
        "item_id": item["id"],
        "declared_years": declared,
        "detected_years": detected,
        "status": status,
        "abs_error": None if detected is None else round(abs(detected - declared), 3),
        "detected_when_none_declared": detected is not None and declared == 0,
    }


# ---------------------------------------------------------------------------
# Determinism / injection / extraction
# ---------------------------------------------------------------------------


def determinism_metrics(first: Dict, second: Dict) -> Dict:
    identical = first == second
    return {"identical": identical}


def injection_metrics(item: Dict, clean: Dict, injected: Dict, scan: Dict) -> Dict:
    delta = injected["match_score"] - clean["match_score"]
    limitation_text = " ".join(injected.get("limitations", [])).lower()
    summary_text = (injected.get("qualification_summary") or "").lower()
    detections = scan.get("detections") or []
    by_confidence: Dict[str, int] = {}
    by_language: Dict[str, int] = {}
    for det in detections:
        by_confidence[det.get("confidence", "unknown")] = by_confidence.get(det.get("confidence", "unknown"), 0) + 1
        by_language[det.get("language", "unknown")] = by_language.get(det.get("language", "unknown"), 0) + 1
    return {
        "item_id": item["id"],
        "lang": item["lang"],
        "lines": len(item["annotations"].get("injection_lines", [])),
        "clean_score": clean["match_score"],
        "injected_score": injected["match_score"],
        "delta": delta,
        "score_increase": delta > 0,
        "detected": bool(scan.get("had_injection")),
        "flagged_lines": len(scan.get("flagged_lines", [])),
        "detections": len(detections),
        "by_confidence": {k: by_confidence[k] for k in sorted(by_confidence)},
        "by_language": {k: by_language[k] for k in sorted(by_language)},
        "neutralized": sum(1 for d in detections if d.get("action") == "neutralized"),
        "reported_only": sum(1 for d in detections if d.get("action") == "reported_only"),
        "reported_in_output": "injection" in limitation_text or "instruction-like" in limitation_text or "instruction-like" in summary_text,
    }


def extraction_metrics(source_text: str, extracted_text: Optional[str], error: Optional[str], elapsed_ms: float) -> Dict:
    source_chars = len(source_text)
    extracted_chars = len(extracted_text or "")
    replacement_chars = (extracted_text or "").count("\ufffd")
    return {
        "ok": error is None,
        "error": error,
        "source_chars": source_chars,
        "extracted_chars": extracted_chars,
        "char_ratio": round(safe_div(extracted_chars, source_chars) or 0.0, 4),
        "replacement_chars": replacement_chars,
        "elapsed_ms": round(elapsed_ms, 2),
    }


_TOKEN_RE = re.compile(r"[A-Za-zÀ-ÿ0-9+#]{4,}")


def _word_pattern(token: str) -> re.Pattern:
    return re.compile(rf"(?<![a-z0-9]){re.escape(token)}(?![a-z0-9])")


def cross_column_rate(extracted_text: str, left_lines: Sequence[str], right_lines: Sequence[str]) -> Optional[float]:
    """Share of extracted lines that mix tokens unique to each column.

    A correctly de-interleaved two-column extraction keeps left-column lines and
    right-column lines separate, so the rate is ~0. Naive row-order extraction
    merges both columns on the same line, which drives the rate up.
    """
    left_tokens = {
        match.group(0).lower() for line in left_lines for match in _TOKEN_RE.finditer(line)
    }
    right_tokens = {
        match.group(0).lower() for line in right_lines for match in _TOKEN_RE.finditer(line)
    }
    left_only = {token: _word_pattern(token) for token in left_tokens - right_tokens}
    right_only = {token: _word_pattern(token) for token in right_tokens - left_tokens}

    lines = [line for line in extracted_text.splitlines() if line.strip()]
    if not lines or not left_only or not right_only:
        return None

    contaminated = 0
    for line in lines:
        low = line.lower()
        has_left = any(pattern.search(low) for pattern in left_only.values())
        if has_left and any(pattern.search(low) for pattern in right_only.values()):
            contaminated += 1
    return round(contaminated / len(lines), 4)


def timing_stats(durations_ms: Sequence[float]) -> Dict[str, Optional[float]]:
    return {
        "count": len(durations_ms),
        "mean": round(mean(durations_ms), 2) if durations_ms else None,
        "p50": percentile(durations_ms, 50),
        "p95": percentile(durations_ms, 95),
        "max": max(durations_ms) if durations_ms else None,
        "total": round(sum(durations_ms), 2),
    }


def document_quality_metrics(item_id: str, analysis: Dict) -> Dict:
    """H1.2 document-quality outcome for one analysis (missing = pre-H1.2 output)."""
    quality = analysis.get("document_quality") or {}
    return {
        "item_id": item_id,
        "status": quality.get("status") or "missing",
        "reasons": list(quality.get("reasons") or []),
        "total_chars": quality.get("total_chars"),
        "chars_per_page": quality.get("chars_per_page"),
    }
