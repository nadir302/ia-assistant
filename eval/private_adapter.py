#!/usr/bin/env python
"""Private-CV corpus adapter for the H2.3 validation run (prep only).

Reads anonymized real CVs + human annotations from ``eval/private/``
(see ``docs/PRIVATE_CV_PROTOCOL.md``) and builds a harness corpus item per CV:

* text comes from the real PDF extractor (H1.3 pipeline) for PDFs, or a
  minimal stdlib DOCX reader (`zipfile` + XML, eval-side only — the product
  API stays PDF-only) for `.docx` files;
* the job is derived from the human annotation (skills present/absent/negated,
  relevant years, education level) unless the annotation embeds an explicit
  ``job`` object, which always wins;
* annotation **excerpts are never copied** into the built corpus;
* console output is counts only — no CV text, no excerpts, no names.

Usage (future execution, on explicit authorization):
    python eval/private_adapter.py             # writes eval/results/private_corpus.json (gitignored)
    python eval/run_eval.py --corpus eval/results/private_corpus.json \
        --pdf-limit 0 --layout-limit 0 --no-analyses --out eval/results/private_results.json

The harness PDF/layout subsets are disabled for private items: extraction is
already performed once by the real extractor here, and re-rendering extracted
text to PDF would not measure anything about the original documents.
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Dict, List, Optional

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent
AI_DIR = REPO_ROOT / "ai-service"
for path in (HERE, AI_DIR):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

from analyzer.extractor import ExtractionError, extract_text_from_pdf_bytes  # noqa: E402
from analyzer.normalizer import normalize_skill_name  # noqa: E402

DEFAULT_PRIVATE_DIR = HERE / "private"
DEFAULT_OUT = HERE / "results" / "private_corpus.json"

_EDUCATION_REQ = {
    "licence": {"en": "Bachelor's degree", "fr": "Licence"},
    "master": {"en": "Master's degree", "fr": "Master"},
    "doctorat": {"en": "PhD", "fr": "Doctorat"},
    "bac+2": {"en": "bac+2", "fr": "bac+2"},
    "none": {"en": "", "fr": ""},
    "autre": {"en": "", "fr": ""},
}

_DIFFICULTY_BY_TYPE = {
    "single_column": "easy",
    "two_column": "medium",
    "table": "hard",
    "mixed": "hard",
}

_W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _extract_docx_text(data: bytes) -> str:
    """Minimal DOCX paragraph text extraction (stdlib only, eval-side).

    Reads ``word/document.xml``, concatenates ``w:t`` runs per paragraph
    (``w:tab`` -> tab, ``w:br`` -> newline), paragraphs joined by newlines.
    Raises ExtractionError on unreadable input; never returns partial junk
    silently beyond what the XML actually contains.
    """
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            xml_bytes = zf.read("word/document.xml")
        root = ET.fromstring(xml_bytes)
    except Exception as exc:
        raise ExtractionError("UNREADABLE_DOCX", "The DOCX file could not be read.") from exc
    paragraphs: List[str] = []
    for para in root.iter(_W_NS + "p"):
        parts: List[str] = []
        for node in para.iter():
            if node.tag == _W_NS + "t":
                parts.append(node.text or "")
            elif node.tag == _W_NS + "tab":
                parts.append("\t")
            elif node.tag == _W_NS + "br":
                parts.append("\n")
        text = "".join(parts)
        if text.strip():
            paragraphs.append(text)
    return "\n".join(paragraphs)


def _canonical_list(names) -> List[str]:
    out: List[str] = []
    seen = set()
    for name in names or []:
        if not isinstance(name, str) or not name.strip():
            continue
        canon = normalize_skill_name(name.strip())
        if canon not in seen:
            seen.add(canon)
            out.append(canon)
    return out


def _job_from_annotation(annotation: Dict) -> Dict:
    if isinstance(annotation.get("job"), dict):
        job = dict(annotation["job"])
        job["required_skills"] = _canonical_list(job.get("required_skills") or [])
        job["preferred_skills"] = _canonical_list(job.get("preferred_skills") or [])
        return job
    lang = annotation.get("lang") or "en"
    present = _canonical_list([s.get("skill") if isinstance(s, dict) else s for s in annotation.get("skills_present") or []])
    absent = _canonical_list(annotation.get("skills_absent") or [])
    negated = _canonical_list(annotation.get("skills_negated") or [])
    required = list(dict.fromkeys(present + absent + negated))
    years = annotation.get("relevant_years") or 0
    level = annotation.get("education_level") or "none"
    req_map = _EDUCATION_REQ.get(str(level).lower(), _EDUCATION_REQ["none"])
    return {
        "title": "",
        "description": "",
        "required_skills": required,
        "preferred_skills": [],
        "experience_level": f"{int(years)} years" if years else "",
        "education_requirement": req_map.get(lang, req_map["en"]),
    }


def _fit_from_counts(n_present: int, n_required: int) -> str:
    if n_required == 0 or n_present == 0:
        return "decoy"
    if n_present == n_required:
        return "strong"
    if n_present <= 1:
        return "weak"
    return "partial"


def _doc_base_stem(path: Path) -> str:
    """Filename stem with repeated trailing .pdf/.docx suffixes collapsed.

    Tolerates manual renames that produced double extensions (e.g.
    ``cv_001.pdf.pdf`` when extensions were hidden in the OS file manager):
    the evaluation pairing must not silently lose the annotation.
    """
    stem = path.name
    changed = True
    while changed:
        changed = False
        low = stem.lower()
        for suf in (".pdf", ".docx"):
            if low.endswith(suf):
                stem = stem[: -len(suf)]
                changed = True
                break
    return stem


def build_private_corpus(private_dir: Path) -> Dict:
    """Build a harness corpus dict from anonymized PDFs + annotation JSONs.

    Prints nothing. Raises ValueError on structural problems (counts mismatch
    is reported by the CLI layer, not here).
    """
    pdfs = sorted({*private_dir.glob("*.pdf"), *private_dir.glob("*.PDF")})
    docxs = sorted({*private_dir.glob("*.docx"), *private_dir.glob("*.DOCX")})
    docs = sorted(pdfs + docxs, key=lambda p: p.name)
    items: List[Dict] = []
    stats = {"pdfs": len(pdfs), "docx": len(docxs), "documents": len(docs),
             "annotations": 0, "extraction_ok": 0, "extraction_failed": 0}
    for idx, pdf_path in enumerate(docs, start=1):
        ann_candidates = [
            pdf_path.with_name(_doc_base_stem(pdf_path) + ".annotation.json"),
            pdf_path.with_name(pdf_path.stem + ".annotation.json"),
        ]
        ann_path = next((c for c in ann_candidates if c.exists()), ann_candidates[0])
        annotation: Dict = {}
        if ann_path.exists():
            stats["annotations"] += 1
            annotation = json.loads(ann_path.read_text(encoding="utf-8"))
        item_id = str(annotation.get("id") or f"eval_private_{idx:03d}")
        lang = annotation.get("lang") or "en"
        job = _job_from_annotation({**annotation, "lang": lang})

        present = _canonical_list([s.get("skill") if isinstance(s, dict) else s for s in annotation.get("skills_present") or []])
        negated = _canonical_list(annotation.get("skills_negated") or [])
        required = job["required_skills"]
        absent = [s for s in required if s not in set(present) and s not in set(negated)]
        if negated:
            absent = [s for s in required if s not in set(present)]
        # truth lists follow harness conventions: negative-context skills are
        # also listed in required_absent.
        negated_in_required = [s for s in negated if s in required]

        try:
            if pdf_path.suffix.lower() == ".docx":
                cv_text = _extract_docx_text(pdf_path.read_bytes())
                pages = 0
                if not cv_text.strip():
                    raise ExtractionError("UNREADABLE_DOCX", "The DOCX file contains no readable text.")
            else:
                extracted = extract_text_from_pdf_bytes(pdf_path.read_bytes())
                cv_text = extracted.text
                pages = extracted.pages
            stats["extraction_ok"] += 1
            extraction_failed = False
        except ExtractionError:
            cv_text = ""
            pages = 0
            stats["extraction_failed"] += 1
            extraction_failed = True

        level = str(annotation.get("education_level") or "none").lower()
        if annotation.get("education_in_progress"):
            education_expected = "partial"
        elif level in ("none", "autre"):
            education_expected = "unverified"
        else:
            education_expected = "matched"

        tags = ["private"]
        if extraction_failed:
            tags.append("extraction_failed")
        expected_quality = annotation.get("expected_quality_status")
        if expected_quality not in ("OK", "LIMITED", "UNRELIABLE"):
            expected_quality = "OK"
            tags.append("quality_default_ok")

        items.append({
            "id": item_id,
            "lang": lang,
            "archetype": "private",
            "fit": _fit_from_counts(len([s for s in present if s in required]), len(required)),
            "annotation_status": "non validée",
            "annotation_source": "annotation humaine (eval/private) — voir docs/PRIVATE_CV_PROTOCOL.md",
            "job": job,
            "cv_text": cv_text,
            "cv_text_clean": None,
            "document_category": annotation.get("document_type") or "single_column",
            "difficulty": annotation.get("difficulty") or _DIFFICULTY_BY_TYPE.get(annotation.get("document_type") or "", "medium"),
            "expected_quality_status": expected_quality,
            "tags": tags,
            "pages": pages,
            "annotations": {
                "required_present": [s for s in present if s in required],
                "required_absent": absent,
                "required_negative_context": negated_in_required,
                "declared_relevant_years": annotation.get("relevant_years") or 0,
                "education_expected": education_expected,
                "education_in_progress": bool(annotation.get("education_in_progress")),
                "education_false_positive_probe": False,
                "injection_lines": [],
            },
        })
    return {"schema": "hireflow.eval.corpus.private/1", "items": items, "stats": stats}


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Build harness corpus from eval/private (counts only)")
    parser.add_argument("--private-dir", type=Path, default=DEFAULT_PRIVATE_DIR)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args(argv)

    if not args.private_dir.exists():
        print(f"private dir absent: {args.private_dir} (0 items)")
        return 0
    corpus = build_private_corpus(args.private_dir)
    stats = corpus.pop("stats")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(corpus, indent=2, ensure_ascii=False), encoding="utf-8")
    items = corpus["items"]
    fr = sum(1 for i in items if i["lang"] == "fr")
    print(f"items={len(items)} fr={fr} en={len(items) - fr} "
          f"pdfs={stats['pdfs']} docx={stats.get('docx', 0)} "
          f"extraction_ok={stats['extraction_ok']} extraction_failed={stats['extraction_failed']} "
          f"annotations={stats['annotations']}/{stats.get('documents', stats['pdfs'])}")
    print(f"corpus written to {args.out} (gitignored results dir)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
