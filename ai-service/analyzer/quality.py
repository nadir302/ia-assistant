"""Document-quality assessment for extracted CV text (H1.2).

The scorer can only be as reliable as the text it receives. This module turns
the raw extracted text into a small set of measurable signals and a status:

* ``OK``         -- text looks complete and clean enough to analyze.
* ``LIMITED``    -- analyzable, but short / noisy / fragmented; results must be
  interpreted with caution (reported in limitations, analysis still runs).
* ``UNRELIABLE`` -- text is empty, garbled or massively duplicated; the HTTP
  layer refuses the analysis with 422 ``DOCUMENT_UNRELIABLE`` instead of
  producing a meaningless score.

Signals are pure functions of the extracted text (plus the page count when the
extractor provides it), so the same input always yields the same assessment.

Threshold calibration (measured on the H1.1 eval corpus and the existing test
fixtures, see ``docs/H1_2_DOCUMENT_QUALITY.md``):

* eval corpus (60 CVs): 405-646 chars, 61-96 words, 0 replacement chars,
  duplication ratio 0.0, ~22-35 chars/line.
* test fixtures: shortest real fixture is 202 chars / 30 words (WEAK_CV) and is
  expected to analyze successfully, hence ``SHORT_TEXT`` is LIMITED (< 250
  chars), never UNRELIABLE by itself. UNRELIABLE reuses the extractor's own
  ``MIN_TEXT_CHARS`` (80) floor.
"""

from __future__ import annotations

from typing import List, Optional

from config import MIN_TEXT_CHARS
from analyzer.schemas import DocumentQuality

# --- Thresholds (see module docstring for calibration) ---
SHORT_TEXT_CHARS = 250            # below -> LIMITED/SHORT_TEXT
HIGH_REPLACEMENT_RATIO = 0.02     # above -> UNRELIABLE (garbled encoding)
MODERATE_DUPLICATION = 0.35       # at/above -> LIMITED (with enough lines)
HIGH_DUPLICATION = 0.60           # at/above -> UNRELIABLE (with enough lines)
DUPLICATION_MIN_LINES = 10        # duplication only meaningful with >=10 lines
LOW_CHARS_PER_PAGE = 200          # below -> LIMITED (sparse/partial page text)
FRAGMENTED_AVG_LINE_CHARS = 8.0   # below -> LIMITED (one-word-per-line output)
FRAGMENTED_MIN_LINES = 10

REPLACEMENT_CHAR = "\ufffd"


def compute_signals(text: str, num_pages: Optional[int] = None) -> dict:
    """Raw measurable signals for ``text``. No status logic lives here."""
    stripped = text.strip()
    total_chars = len(stripped)
    lines = [line.strip() for line in stripped.splitlines() if line.strip()]
    line_count = len(lines)

    if line_count >= 2:
        duplication_ratio = 1.0 - (len(set(lines)) / line_count)
    else:
        duplication_ratio = 0.0

    pages = num_pages if (num_pages is not None and num_pages > 0) else None
    chars_per_page = round(total_chars / pages, 1) if pages else None

    return {
        "total_chars": total_chars,
        "word_count": len(stripped.split()) if stripped else 0,
        "pages": pages,
        "chars_per_page": chars_per_page,
        "replacement_ratio": round(
            stripped.count(REPLACEMENT_CHAR) / total_chars, 4
        ) if total_chars else 0.0,
        "duplication_ratio": round(duplication_ratio, 4),
        "avg_line_chars": round(total_chars / line_count, 1) if line_count else 0.0,
        "_line_count": line_count,
    }


def assess_document_quality(text: str, num_pages: Optional[int] = None) -> DocumentQuality:
    """Assess extraction quality. Deterministic; never raises on bad input."""
    signals = compute_signals(text, num_pages=num_pages)
    line_count = signals.pop("_line_count")

    reasons: List[str] = []

    # --- UNRELIABLE conditions (analysis refused at the HTTP layer) ---
    if signals["total_chars"] < MIN_TEXT_CHARS:
        reasons.append("TEXT_TOO_SHORT")
    if signals["replacement_ratio"] > HIGH_REPLACEMENT_RATIO:
        reasons.append("HIGH_REPLACEMENT_RATIO")
    if line_count >= DUPLICATION_MIN_LINES and signals["duplication_ratio"] >= HIGH_DUPLICATION:
        reasons.append("HIGH_DUPLICATION")

    unreliable_reasons = list(reasons)

    # --- LIMITED conditions (analysis runs, but flagged) ---
    if signals["total_chars"] >= MIN_TEXT_CHARS and signals["total_chars"] < SHORT_TEXT_CHARS:
        reasons.append("SHORT_TEXT")
    if 0 < signals["replacement_ratio"] <= HIGH_REPLACEMENT_RATIO:
        reasons.append("REPLACEMENT_CHARS_PRESENT")
    if (
        line_count >= DUPLICATION_MIN_LINES
        and MODERATE_DUPLICATION <= signals["duplication_ratio"] < HIGH_DUPLICATION
    ):
        reasons.append("MODERATE_DUPLICATION")
    if signals["chars_per_page"] is not None and signals["chars_per_page"] < LOW_CHARS_PER_PAGE:
        reasons.append("LOW_CHARS_PER_PAGE")
    if (
        line_count >= FRAGMENTED_MIN_LINES
        and 0 < signals["avg_line_chars"] < FRAGMENTED_AVG_LINE_CHARS
    ):
        reasons.append("FRAGMENTED_TEXT")

    if unreliable_reasons:
        status = "UNRELIABLE"
        reasons = unreliable_reasons
    elif reasons:
        status = "LIMITED"
    else:
        status = "OK"
        reasons = []

    return DocumentQuality(status=status, reasons=reasons, **signals)
