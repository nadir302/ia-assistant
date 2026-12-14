"""H1.2 document-quality tests: signals, thresholds, scorer and HTTP refusal."""

import io
import json
import os

import pytest

os.environ["INTERNAL_API_KEY"] = "test-internal-key"

from analyzer.quality import assess_document_quality  # noqa: E402
from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402
from tests.helpers import STRONG_CV, make_pdf  # noqa: E402

JOB = JobInput(
    title="Frontend Engineer",
    description="Build frontend apps with React and TypeScript.",
    required_skills=["React", "TypeScript", "CSS"],
    preferred_skills=[],
    experience_level="Mid",
    education_requirement="Bachelor degree",
)


def _unique_lines(count, prefix="line"):
    return "\n".join(f"{prefix} {i} with some unique content here" for i in range(count))


# --- Pure assessment -------------------------------------------------------


def test_clean_long_text_is_ok():
    quality = assess_document_quality(STRONG_CV)
    assert quality.status == "OK"
    assert quality.reasons == []
    assert quality.replacement_ratio == 0.0
    assert quality.total_chars >= 250


def test_empty_and_tiny_text_are_unreliable():
    for text in ("", "   \n  ", "Short CV"):
        quality = assess_document_quality(text)
        assert quality.status == "UNRELIABLE", repr(text)
        assert "TEXT_TOO_SHORT" in quality.reasons


def test_short_but_readable_text_is_limited_not_unreliable():
    text = ("Python developer with experience building APIs and data tools. " * 3).strip()
    assert 80 <= len(text) < 250
    quality = assess_document_quality(text)
    assert quality.status == "LIMITED"
    assert quality.reasons == ["SHORT_TEXT"]


def test_heavy_replacement_chars_are_unreliable():
    text = _unique_lines(20) + ("\ufffd" * 60)
    quality = assess_document_quality(text)
    assert quality.status == "UNRELIABLE"
    assert "HIGH_REPLACEMENT_RATIO" in quality.reasons


def test_few_replacement_chars_are_limited():
    text = _unique_lines(20) + " \ufffd"
    quality = assess_document_quality(text)
    assert quality.status == "LIMITED"
    assert quality.reasons == ["REPLACEMENT_CHARS_PRESENT"]


def test_massive_duplication_is_unreliable():
    text = "\n".join(["Repeated identical line about experience"] * 25)
    quality = assess_document_quality(text)
    assert quality.status == "UNRELIABLE"
    assert "HIGH_DUPLICATION" in quality.reasons
    assert quality.duplication_ratio >= 0.6


def test_moderate_duplication_is_limited():
    # 20 lines, 10 identical + 10 unique -> duplication ratio 1 - 11/20 = 0.45
    lines = [f"A unique opening line {i} about this candidate" for i in range(10)] + [
        "Repeated identical line about experience"
    ] * 10
    quality = assess_document_quality("\n".join(lines))
    assert quality.status == "LIMITED"
    assert "MODERATE_DUPLICATION" in quality.reasons
    assert 0.35 <= quality.duplication_ratio < 0.6


def test_low_chars_per_page_is_limited_when_pages_known():
    text = _unique_lines(10)  # ~380 chars over 3 pages -> ~127 chars/page
    quality = assess_document_quality(text, num_pages=3)
    assert quality.status == "LIMITED"
    assert "LOW_CHARS_PER_PAGE" in quality.reasons
    assert quality.pages == 3
    assert quality.chars_per_page is not None and quality.chars_per_page < 200


def test_fragmented_one_word_lines_are_limited():
    text = "\n".join(f"w{i:03d}x" for i in range(60))
    quality = assess_document_quality(text)
    assert quality.status == "LIMITED"
    assert "FRAGMENTED_TEXT" in quality.reasons


def test_pages_none_means_chars_per_page_unknown_not_zero():
    quality = assess_document_quality(STRONG_CV, num_pages=None)
    assert quality.pages is None
    assert quality.chars_per_page is None
    assert quality.status == "OK"


# --- Scorer integration ----------------------------------------------------


def test_scorer_reports_document_quality_ok_on_clean_cv():
    result = analyze_cv_text(STRONG_CV, JOB)
    assert result.document_quality is not None
    assert result.document_quality.status == "OK"
    assert not any("Document quality" in item for item in result.limitations)


def test_scorer_flags_unreliable_text_but_still_scores_directly():
    garbled = ("\ufffd" * 40) + " " + _unique_lines(15)
    result = analyze_cv_text(garbled, JOB)
    assert result.document_quality.status == "UNRELIABLE"
    assert any("Document quality is UNRELIABLE" in item for item in result.limitations)


def test_scorer_flags_limited_text_in_limitations_and_summary():
    short = ("Python developer with experience building APIs and data tools. " * 3).strip()
    result = analyze_cv_text(short, JOB)
    assert result.document_quality.status == "LIMITED"
    assert any("Document quality is LIMITED" in item for item in result.limitations)
    assert "Document quality: LIMITED" in result.qualification_summary


# --- HTTP layer -------------------------------------------------------------


@pytest.fixture()
def client():
    from app import app

    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


def _post(client, cv_bytes):
    data = {
        "cv": (io.BytesIO(cv_bytes), "cv.pdf"),
        "job": json.dumps({
            "title": "Frontend Engineer",
            "description": "Build frontend apps with React and TypeScript.",
            "required_skills": ["React", "TypeScript", "CSS"],
            "preferred_skills": [],
            "experience_level": "Mid",
            "education_requirement": "Bachelor degree",
        }),
    }
    return client.post(
        "/analyze",
        data=data,
        content_type="multipart/form-data",
        headers={"X-Internal-Api-Key": "test-internal-key"},
    )


def test_http_ok_payload_includes_document_quality(client):
    res = _post(client, make_pdf(STRONG_CV))
    assert res.status_code == 200
    body = res.get_json()
    assert body["document_quality"]["status"] == "OK"
    assert body["document_quality"]["pages"] == 1
    assert body["document_quality"]["chars_per_page"] is not None


def test_http_refuses_unreliable_duplicated_document(client):
    duplicated = "\n".join(["Repeated identical line about experience"] * 25)
    res = _post(client, make_pdf(duplicated))
    assert res.status_code == 422
    body = res.get_json()
    assert body["error"]["code"] == "DOCUMENT_UNRELIABLE"
    assert body["error"]["document_quality"]["status"] == "UNRELIABLE"
    assert "HIGH_DUPLICATION" in body["error"]["document_quality"]["reasons"]
