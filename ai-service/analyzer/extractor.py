import io
import os
import tempfile
from dataclasses import dataclass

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
                page_text = page.extract_text() or ""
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
