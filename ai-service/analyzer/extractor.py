import os
import tempfile
from dataclasses import dataclass
from typing import List, Dict, Any

import pdfplumber

from config import MIN_TEXT_CHARS, MAX_TEXT_CHARS


class ExtractionError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class ExtractionResult:
    text: str
    pages: int


def _group_words_into_lines(words: List[Dict[str, Any]], y_tolerance: float = 3.0) -> List[List[Dict[str, Any]]]:
    """Group words into lines by vertical proximity."""
    if not words:
        return []
    sorted_words = sorted(words, key=lambda w: (float(w.get("top", 0)), float(w.get("x0", 0))))
    lines: List[List[Dict[str, Any]]] = []
    current: List[Dict[str, Any]] = [sorted_words[0]]
    current_top = float(sorted_words[0].get("top", 0))
    for w in sorted_words[1:]:
        top = float(w.get("top", 0))
        if abs(top - current_top) <= y_tolerance:
            current.append(w)
        else:
            lines.append(sorted(current, key=lambda x: float(x.get("x0", 0))))
            current = [w]
            current_top = top
    lines.append(sorted(current, key=lambda x: float(x.get("x0", 0))))
    return lines


def _detect_columns(words: List[Dict[str, Any]], page_width: float) -> List[float]:
    """Return x split points for columns (0 or 1 split => 1 or 2 columns)."""
    if not words or page_width <= 0:
        return []

    # Cluster by x0 using gap detection (handles sidebar layouts too).
    xs = sorted(float(w.get("x0", 0)) for w in words)
    if len(xs) < 20:
        return []

    # Find largest gaps between consecutive unique x0 starts in the central area.
    uniq = sorted(set(round(x, 1) for x in xs))
    gaps = []
    for a, b in zip(uniq, uniq[1:]):
        gap = b - a
        # candidate split must be in a reasonable area (not at extreme edges)
        mid_gap = (a + b) / 2
        if gap >= page_width * 0.04 and page_width * 0.18 <= mid_gap <= page_width * 0.82:
            gaps.append((gap, a, b))

    gaps.sort(reverse=True)
    for gap, a, b in gaps:
        split_x = (a + b) / 2
        left = [w for w in words if float(w.get("x0", 0)) < split_x - 2]
        right = [w for w in words if float(w.get("x0", 0)) >= split_x - 2]
        if len(left) < 8 or len(right) < 8:
            continue
        left_tops = set(round(float(w.get("top", 0))) for w in left)
        right_tops = set(round(float(w.get("top", 0))) for w in right)
        if len(left_tops) < 4 or len(right_tops) < 4:
            continue
        # Ensure both columns have some vertical overlap (same page region) — typical of sidebars
        overlap = len(left_tops & right_tops)
        if overlap < 2 and min(len(left_tops), len(right_tops)) > 5:
            # still allow if they clearly form columns (one may be longer)
            pass
        # Avoid false split when "right" words are just right-aligned endings of same column
        left_max = max(float(w.get("x1", w.get("x0", 0))) for w in left)
        right_min = min(float(w.get("x0", 0)) for w in right)
        if right_min - left_max < page_width * 0.02:
            continue
        # Real sidebar/2-col layout: right column starts in middle area, not near right margin
        if right_min < page_width * 0.20 or right_min > page_width * 0.75:
            continue
        left_min = min(float(w.get("x0", 0)) for w in left)
        if left_min > page_width * 0.35:
            continue
        return [split_x]

    return []


def _extract_page_text(page) -> str:
    """Extract text from a single page, handling multi-column layouts."""
    words = page.extract_words(use_text_flow=False, keep_blank_chars=False, extra_attrs=["size"]) or []
    if not words:
        # fallback
        return (page.extract_text() or "").strip()

    splits = _detect_columns(words, float(page.width or 0))
    if not splits:
        # single column: reconstruct by lines
        lines = _group_words_into_lines(words)
        return "\n".join(" ".join(w["text"] for w in line if w.get("text")) for line in lines).strip()

    split_x = splits[0]
    # Assign each line to column(s)
    lines = _group_words_into_lines(words)
    left_lines: List[str] = []
    right_lines: List[str] = []
    # For each line, split words by column boundary
    for line in lines:
        left_words = [w for w in line if float(w.get("x0", 0)) < split_x]
        right_words = [w for w in line if float(w.get("x0", 0)) >= split_x]
        left_text = " ".join(w["text"] for w in left_words if w.get("text")).strip()
        right_text = " ".join(w["text"] for w in right_words if w.get("text")).strip()
        # If a line clearly belongs to one column, keep it there.
        # If it spans (e.g. a full-width heading), put it in left and mark boundary.
        if left_text and right_text:
            # Two-column row: split into their own columns (never merge sidebar + content)
            left_lines.append(left_text)
            right_lines.append(right_text)
        elif left_text:
            left_lines.append(left_text)
        elif right_text:
            right_lines.append(right_text)

    parts = []
    if left_lines:
        parts.append("\n".join(left_lines))
    if right_lines:
        parts.append("\n".join(right_lines))
    return "\n".join(parts).strip()


def extract_text_from_pdf_bytes(pdf_bytes: bytes) -> ExtractionResult:
    """Extract text from PDF bytes using pdfplumber. Uses a safe temp file."""
    if not pdf_bytes:
        raise ExtractionError("UNREADABLE_PDF", "The uploaded PDF is empty.")

    # Basic magic-bytes check
    if not pdf_bytes.startswith(b"%PDF"):
        raise ExtractionError("UNREADABLE_PDF", "The uploaded file is not a valid PDF.")

    tmp_path = None
    try:
        fd, tmp_path = tempfile.mkstemp(suffix=".pdf")
        with os.fdopen(fd, "wb") as f:
            f.write(pdf_bytes)

        texts = []
        with pdfplumber.open(tmp_path) as pdf:
            page_count = len(pdf.pages)
            for page in pdf.pages:
                page_text = _extract_page_text(page)
                if page_text.strip():
                    texts.append(page_text)

        raw = "\n".join(texts).strip()
        # normalize whitespace but preserve line breaks enough for evidence
        cleaned = "\n".join(line.rstrip() for line in raw.splitlines())
        cleaned = cleaned.strip()

        if len(cleaned) > MAX_TEXT_CHARS:
            cleaned = cleaned[:MAX_TEXT_CHARS]

        if not cleaned:
            raise ExtractionError(
                "NO_TEXT_EXTRACTED",
                "No readable text could be extracted. The PDF may be scanned or image-only.",
            )
        if len(cleaned) < MIN_TEXT_CHARS:
            raise ExtractionError(
                "NO_TEXT_EXTRACTED",
                "Extracted text is too short to analyze reliably. The PDF may be scanned or incomplete.",
            )

        return ExtractionResult(text=cleaned, pages=page_count)
    except ExtractionError:
        raise
    except Exception as e:
        raise ExtractionError("UNREADABLE_PDF", f"Could not read the PDF: {str(e)[:120]}")
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
