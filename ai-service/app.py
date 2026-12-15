"""HireFlow AI service - Flask (private, called only by Express)."""

import hmac
import json
import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from pydantic import ValidationError

# Load .env from ai-service directory (not just cwd)
load_dotenv(Path(__file__).resolve().parent / ".env")

from config import INTERNAL_API_KEY as CONFIG_KEY, MAX_PDF_BYTES, PORT  # noqa: E402
from analyzer.extractor import extract_text_from_pdf_bytes, ExtractionError  # noqa: E402
from analyzer.job_description import analyze_job_description  # noqa: E402
from analyzer.schemas import JobDescriptionAnalysis, JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_PDF_BYTES + 256 * 1024  # small overhead for multipart/job field


def _get_api_key() -> str:
    # read dynamically so tests can set env
    return os.getenv("INTERNAL_API_KEY", "") or CONFIG_KEY


def _require_internal_key():
    """Reject any request without the shared INTERNAL_API_KEY header (constant-time compare)."""
    expected = _get_api_key()
    provided = request.headers.get("X-Internal-Api-Key", "")
    if not expected or not hmac.compare_digest(provided, expected):
        return jsonify({"error": {"code": "UNAUTHORIZED", "message": "Internal API key required."}}), 401
    return None


@app.errorhandler(413)
def too_large(_e):
    return jsonify({"error": {"code": "FILE_TOO_LARGE", "message": "Uploaded file is too large."}}), 413


@app.get("/health")
def health():
    return jsonify({"service": "hireflow-ai", "status": "ok"})


@app.post("/analyze")
def analyze():
    auth_err = _require_internal_key()
    if auth_err:
        return auth_err

    # Expect multipart: cv (file), job (json string)
    if "cv" not in request.files:
        return jsonify({"error": {"code": "INVALID_INPUT", "message": "Missing required file field 'cv' (PDF)."}}), 400

    cv_file = request.files["cv"]
    if not cv_file or not cv_file.filename:
        return jsonify({"error": {"code": "INVALID_INPUT", "message": "Missing CV PDF file."}}), 400

    # Read bytes (never trust filename; never persist with user-provided name)
    cv_bytes = cv_file.read()
    if not cv_bytes:
        return jsonify({"error": {"code": "INVALID_INPUT", "message": "Uploaded CV file is empty."}}), 400
    if len(cv_bytes) > MAX_PDF_BYTES:
        return jsonify({"error": {"code": "FILE_TOO_LARGE", "message": "CV exceeds 5 MB limit."}}), 413

    # Basic PDF validation (MIME-ish + magic bytes)
    content_type = (cv_file.content_type or "").lower()
    if content_type and content_type not in ("application/pdf", "application/octet-stream"):
        return jsonify({"error": {"code": "INVALID_FILE_TYPE", "message": "Only PDF files are accepted."}}), 400
    if not cv_bytes.startswith(b"%PDF"):
        return jsonify({"error": {"code": "INVALID_FILE_TYPE", "message": "Uploaded file is not a valid PDF."}}), 400

    job_raw = request.form.get("job")
    if not job_raw:
        return jsonify({"error": {"code": "INVALID_INPUT", "message": "Missing required form field 'job' (JSON)."}}), 400
    try:
        job_data = json.loads(job_raw)
    except Exception:
        return jsonify({"error": {"code": "INVALID_INPUT", "message": "Field 'job' must be valid JSON."}}), 400

    try:
        job = JobInput.model_validate(job_data)
    except ValidationError as e:
        return jsonify({"error": {"code": "INVALID_INPUT", "message": "Invalid job payload.", "details": e.errors()[:10]}}), 400

    try:
        extraction = extract_text_from_pdf_bytes(cv_bytes)
    except ExtractionError as e:
        status = 422 if e.code in ("NO_TEXT_EXTRACTED", "UNREADABLE_PDF") else 400
        return jsonify({"error": {"code": e.code, "message": e.message}}), status

    result = analyze_cv_text(extraction.text, job, num_pages=extraction.pages, page_starts=extraction.page_starts or None)

    # H1.2: refuse instead of scoring text that cannot support a dependable
    # analysis. The backend transmits 422 codes/messages unchanged.
    quality = result.document_quality
    if quality is not None and quality.status == "UNRELIABLE":
        reasons = ", ".join(quality.reasons) or "UNKNOWN"
        return jsonify({
            "error": {
                "code": "DOCUMENT_UNRELIABLE",
                "message": f"The extracted CV text is not reliable enough to analyze ({reasons}).",
                "document_quality": quality.model_dump(mode="json"),
            }
        }), 422

    payload = result.model_dump()
    return jsonify(payload), 200


@app.post("/analyze-job-description")
def analyze_job_description_endpoint():
    """Deterministic draft extraction from a free-text job description.

    Recruiter reviews the draft before anything becomes authoritative;
    inferred items are never mandatory automatically.
    """
    auth_err = _require_internal_key()
    if auth_err:
        return auth_err
    body = request.get_json(silent=True) or {}
    description = str(body.get("description") or "").strip()
    if not description:
        return jsonify({"error": {"code": "INVALID_INPUT", "message": "Missing required field 'description'."}}), 400
    if len(description) > 20_000:
        return jsonify({"error": {"code": "INVALID_INPUT", "message": "Description is too long."}}), 400
    draft = JobDescriptionAnalysis.model_validate(analyze_job_description(description))
    return jsonify(draft.model_dump()), 200


def _validate_startup_config():
    env = (os.getenv("FLASK_ENV") or os.getenv("APP_ENV") or os.getenv("ENV") or "").lower()
    key = _get_api_key()
    if env == "production" and (not key or key == "dev-internal-key"):
        raise RuntimeError("INTERNAL_API_KEY must be set to a strong secret in production (not missing, not dev-internal-key).")


if __name__ == "__main__":
    _validate_startup_config()
    app.run(host="0.0.0.0", port=PORT)
