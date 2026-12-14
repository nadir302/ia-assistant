import os
import re
import tempfile
from dataclasses import dataclass, field
from typing import List, Dict, Any, Tuple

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
    # Char offsets (in final text) where each non-empty extracted page starts.
    # Used only to attribute evidence to document pages (additive).
    page_starts: List[int] = field(default_factory=list)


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
        # Validate: both sides have enough words and lines.
        # H1.3: 5 words (was 8) so short skill sidebars qualify; the distinct-tops
        # requirement and the aligned-table guard in _extract_page_text limit
        # false gutters from right-aligned fragments (e.g. 1-2 date columns).
        left_words = [w for w in words if (float(w.get("x0", 0)) + float(w.get("x1", 0))) / 2.0 < split_x]
        right_words = [w for w in words if (float(w.get("x0", 0)) + float(w.get("x1", 0))) / 2.0 >= split_x]
        if len(left_words) < 5 or len(right_words) < 5:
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


def _looks_like_aligned_table(words: List[Dict[str, Any]], splits: List[float]) -> bool:
    """True when gutter-separated segments are short table cells, not prose columns.

    Prose columns have long sentence-like segments on at least one side; table
    rows (borderless) have short segments (<=3 words) on *every* side. A sidebar
    of one-word skills next to long prose lines is therefore not a table.
    """
    lines = _group_words_into_lines(words)
    crossing = 0
    short_max_lines = 0
    multi_short_lines = 0
    for line in lines:
        sides: Dict[int, int] = {}
        for w in line:
            col = _assign_column((float(w.get("x0", 0)) + float(w.get("x1", 0))) / 2.0, splits)
            sides[col] = sides.get(col, 0) + 1
        if len(sides) >= 2:
            crossing += 1
            if max(sides.values()) <= 3:
                short_max_lines += 1
                if len(sides) >= 3:
                    multi_short_lines += 1
    if crossing < 3:
        return False
    # Rule 1: >=3 rows split into >=3 short cells -> aligned table (role|company|dates),
    # even if a stray 2-segment line (e.g. an education line) is longer.
    if multi_short_lines >= 3:
        return True
    # Rule 2: (almost) every crossing line is short on all sides -> 2-column table.
    # >=80% (not merely >=60%): a sidebar whose main column starts with a few
    # short title lines aligned with one-word skill lines must stay prose.
    return (short_max_lines / crossing) >= 0.8


def _extract_ruled_table_blocks(page, words: List[Dict[str, Any]]):
    """Ruled-table blocks (pdfplumber default strategy) as row lines.

    Returns (blocks, consumed_word_indexes) where blocks are (top, [lines]).
    Borderless tables are handled by row-wise grouping (see _looks_like_aligned_table);
    the text strategy is deliberately not used: it false-positives on prose columns.
    """
    try:
        found = page.find_tables()
        extracted = page.extract_tables()
    except Exception:
        return [], set()
    if not found or len(found) != len(extracted):
        return [], set()

    blocks = []
    consumed = set()
    for table, rows_data in zip(found, extracted):
        n_cols = max((len(r) for r in rows_data), default=0)
        rendered = []
        for row in rows_data:
            cells = []
            for cell in row:
                text = " ".join((cell or "").split())
                if text:
                    cells.append(text)
            if cells:
                rendered.append(" | ".join(cells))
        if len(rows_data) < 2 or n_cols < 2 or len(rendered) < 2:
            continue
        x0, top, x1, bottom = [float(v) for v in table.bbox]
        for wi, w in enumerate(words):
            cx = (float(w.get("x0", 0)) + float(w.get("x1", 0))) / 2.0
            cy = (float(w.get("top", 0)) + float(w.get("bottom", 0))) / 2.0
            if x0 <= cx <= x1 and top <= cy <= bottom:
                consumed.add(wi)
        blocks.append((top, rendered))
    return blocks, consumed


def _extract_page_text(page) -> str:
    """Extract text from a single page, handling multi-column layouts."""
    words = page.extract_words(use_text_flow=False, keep_blank_chars=False, extra_attrs=["size"]) or []
    if not words:
        return (page.extract_text() or "").strip()

    # Ruled tables first: render rows in reading order, spliced by vertical position.
    table_blocks, consumed = _extract_ruled_table_blocks(page, words)
    if table_blocks:
        remaining = [w for i, w in enumerate(words) if i not in consumed]
        segments: List[Tuple[float, int, str]] = []
        seq = 0
        for top, block_lines in table_blocks:
            segments.append((top, seq, "\n".join(block_lines)))
            seq += 1
        if remaining:
            for line_words in _group_words_into_lines(remaining):
                text_line = " ".join(w["text"] for w in line_words if w.get("text")).strip()
                if text_line:
                    segments.append((float(line_words[0].get("top", 0)), seq, text_line))
                    seq += 1
        segments.sort(key=lambda s: (s[0], s[1]))
        return "\n".join(text for _top, _seq, text in segments).strip()

    splits = _detect_gutters(words, float(page.width or 0))
    if splits and _looks_like_aligned_table(words, splits):
        # Borderless table rows must stay together line by line (role | company | dates);
        # splitting them into columns would destroy date/role association.
        splits = []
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


def _digit_normalized(line: str) -> str:
    return re.sub(r"\d+", "#", line.strip().lower())


def _zone_line_indexes(lines: List[str]) -> set:
    """Indexes of the first 2 and last 2 non-empty lines (header/footer zones)."""
    nonempty = [i for i, l in enumerate(lines) if l.strip()]
    if not nonempty:
        return set()
    return set(nonempty[:2]) | set(nonempty[-2:])


def _strip_repeated_headfoot(page_texts: List[str]) -> List[str]:
    """Remove running headers/footers repeated across pages (keep first page's).

    A line (digits normalized, so "Page 2" matches "Page 3") appearing in the
    header/footer zone of at least half the pages (min 2 pages) is removed from
    every page after the first. Content lines are untouched.
    """
    n = len(page_texts)
    if n < 2:
        return page_texts
    page_lines = [t.splitlines() for t in page_texts]
    pages_by_norm: Dict[str, set] = {}
    for pi, lines in enumerate(page_lines):
        for idx in _zone_line_indexes(lines):
            pages_by_norm.setdefault(_digit_normalized(lines[idx]), set()).add(pi)
    threshold = max(2, (n + 1) // 2)
    repeated = {norm for norm, pages in pages_by_norm.items() if len(pages) >= threshold and norm}
    if not repeated:
        return page_texts
    result = [page_texts[0]]
    for lines in page_lines[1:]:
        zone = _zone_line_indexes(lines)
        kept = [
            line for i, line in enumerate(lines)
            if i not in zone or _digit_normalized(line) not in repeated
        ]
        result.append("\n".join(kept))
    return result


def _collapse_consecutive_duplicates(text: str) -> str:
    """Collapse runs of identical consecutive non-empty lines (extraction artifacts)."""
    out: List[str] = []
    previous = None
    for line in text.splitlines():
        stripped = line.strip()
        if stripped and stripped == previous:
            continue
        out.append(line)
        previous = stripped if stripped else None
    return "\n".join(out)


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

        texts = _strip_repeated_headfoot(texts)

        def _clean_segment(segment: str, collapse: bool) -> str:
            cleaned_seg = "\n".join(line.rstrip() for line in segment.splitlines()).strip()
            if collapse:
                cleaned_seg = _collapse_consecutive_duplicates(cleaned_seg).strip()
            return cleaned_seg

        raw_segments = [_clean_segment(t, collapse=False) for t in texts]
        deduped_segments = [_clean_segment(t, collapse=True) for t in texts]
        # Collapse consecutive-duplicate artifacts only when the document stays
        # analyzable without them; a wholly duplicated document keeps its raw
        # text so the H1.2 quality gate refuses it as UNRELIABLE (unchanged).
        use_deduped = len("\n".join(s for s in deduped_segments if s)) >= MIN_TEXT_CHARS
        chosen = deduped_segments if use_deduped else raw_segments
        segments = [s for s in chosen if s]
        page_starts: List[int] = []
        _pos = 0
        for _seg in segments:
            page_starts.append(_pos)
            _pos += len(_seg) + 1
        cleaned = "\n".join(segments)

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

        return ExtractionResult(text=cleaned, pages=page_count, page_starts=page_starts)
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
