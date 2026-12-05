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


def _detect_gutters(words: List[Dict[str, Any]], page_width: float) -> List[float]:
    """
    Detect vertical gutters using a page-level whitespace profile.
    Returns split x positions (column boundaries).
    """
    if not words or page_width <= 0:
        return []

    # Build line groups to count how many visual rows exist
    lines = _group_words_into_lines(words)
    if len(lines) < 4:
        return []

    # Profile resolution: 2pt bins across page width
    bin_size = 2.0
    nbins = max(1, int(page_width / bin_size) + 1)
    coverage = [0] * nbins

    # For each line, mark bins covered by any word on that line
    for line in lines:
        covered = set()
        for w in line:
            x0 = max(0.0, float(w.get("x0", 0)))
            x1 = min(page_width, float(w.get("x1", x0)))
            b0 = max(0, int(x0 / bin_size))
            b1 = min(nbins - 1, int(x1 / bin_size))
            for b in range(b0, b1 + 1):
                covered.add(b)
        for b in covered:
            coverage[b] += 1

    # A gutter bin is covered by very few lines (near-zero). Use a small threshold
    # relative to total line count to tolerate occasional overlap/noise.
    line_count = len(lines)
    max_cov = max(1, int(line_count * 0.08))  # <=8% of lines may cross

    # Ignore margins (left/right 8% of page)
    left_margin = int((page_width * 0.08) / bin_size)
    right_margin = int((page_width * 0.92) / bin_size)

    # Find contiguous gutter ranges
    ranges = []
    start = None
    for b in range(left_margin, min(right_margin, nbins)):
        if coverage[b] <= max_cov:
            if start is None:
                start = b
        else:
            if start is not None:
                ranges.append((start, b - 1))
                start = None
    if start is not None:
        ranges.append((start, min(right_margin, nbins) - 1))

    # Keep gutters that are wide enough (>= ~8pt) and create meaningful columns
    gutters = []
    for a, b in ranges:
        width_pt = (b - a + 1) * bin_size
        if width_pt < 6:
            continue
        center_bin = (a + b) / 2.0
        split_x = center_bin * bin_size
        # Validate: both sides have enough words and lines
        left_words = [w for w in words if (float(w.get("x0", 0)) + float(w.get("x1", 0))) / 2.0 < split_x]
        right_words = [w for w in words if (float(w.get("x0", 0)) + float(w.get("x1", 0))) / 2.0 >= split_x]
        if len(left_words) < 8 or len(right_words) < 8:
            continue
        left_tops = set(round(float(w.get("top", 0))) for w in left_words)
        right_tops = set(round(float(w.get("top", 0))) for w in right_words)
        if len(left_tops) < 3 or len(right_tops) < 3:
            continue
        # Avoid gutters too close to edge (column must be reasonably wide)
        if split_x < page_width * 0.15 or split_x > page_width * 0.85:
            continue
        # Right column must actually start near the gutter (real column), not be right-aligned fragments
        right_min_x0 = min(float(w.get("x0", 0)) for w in right_words)
        left_max_x1 = max(float(w.get("x1", 0)) for w in left_words)
        if right_min_x0 > split_x + page_width * 0.18:
            continue
        if left_max_x1 < split_x - page_width * 0.35:
            # left side doesn't reach near gutter at all (unlikely real column)
            pass
        # Require some overlap in y (both columns present in same page region) or both substantial
        y_overlap = len(left_tops & right_tops)
        if y_overlap < 2 and min(len(left_tops), len(right_tops)) < 6:
            continue
        gutters.append((width_pt, split_x, a, b))

    if not gutters:
        return []

    # Prefer the widest gutter; if multiple wide gutters exist, take them (max 2 splits -> 3 cols)
    gutters.sort(reverse=True)
    # Keep gutters that are not too close to each other
    selected = []
    for width_pt, split_x, a, b in gutters:
        if any(abs(split_x - sx) < page_width * 0.15 for sx in selected):
            continue
        selected.append(split_x)
        if len(selected) >= 2:
            break
    return sorted(selected)


def _assign_column(x_center: float, splits: List[float]) -> int:
    for i, sx in enumerate(splits):
        if x_center < sx:
            return i
    return len(splits)


def _extract_page_text(page) -> str:
    """Extract text from a single page, handling multi-column layouts."""
    words = page.extract_words(use_text_flow=False, keep_blank_chars=False, extra_attrs=["size"]) or []
    if not words:
        return (page.extract_text() or "").strip()

    splits = _detect_gutters(words, float(page.width or 0))
    if not splits:
        lines = _group_words_into_lines(words)
        return "\n".join(" ".join(w["text"] for w in line if w.get("text")) for line in lines).strip()

    # Assign each word to a column by x-center, then rebuild per column top-to-bottom.
    columns: Dict[int, List[Dict[str, Any]]] = {i: [] for i in range(len(splits) + 1)}
    for w in words:
        x_center = (float(w.get("x0", 0)) + float(w.get("x1", 0))) / 2.0
        col = _assign_column(x_center, splits)
        columns.setdefault(col, []).append(w)

    parts: List[str] = []
    for col_idx in sorted(columns.keys()):
        col_words = columns[col_idx]
        if not col_words:
            continue
        col_lines = _group_words_into_lines(col_words)
        col_text = "\n".join(" ".join(w["text"] for w in line if w.get("text")) for line in col_lines).strip()
        if col_text:
            parts.append(col_text)

    return "\n".join(parts).strip()


def extract_text_from_pdf_bytes(pdf_bytes: bytes) -> ExtractionResult:
    """Extract text from PDF bytes using pdfplumber. Uses a safe temp file."""
    if not pdf_bytes:
        raise ExtractionError("UNREADABLE_PDF", "The uploaded PDF is empty.")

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
        cleaned = "\n".join(line.rstrip() for line in raw.splitlines()).strip()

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
