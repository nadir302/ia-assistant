import json
import os

import pytest

# Ensure API key is set for tests before importing app
os.environ["INTERNAL_API_KEY"] = "test-internal-key"

from app import app  # noqa: E402
from config import WEIGHTS  # noqa: E402
from analyzer.normalizer import normalize_skill_name  # noqa: E402
from tests.helpers import make_pdf, STRONG_CV, PARTIAL_CV, WEAK_CV, INJECTION_CV, SENSITIVE_BASE_CV  # noqa: E402


@pytest.fixture()
def client():
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


def auth_headers():
    return {"X-Internal-Api-Key": "test-internal-key"}


def post_analyze(client, cv_bytes, job, headers=None, filename="cv.pdf", content_type="application/pdf"):
    data = {
        "cv": (io_bytes(cv_bytes), filename),
        "job": json.dumps(job),
    }
    hdrs = auth_headers() if headers is None else headers
    return client.post("/analyze", data=data, content_type="multipart/form-data", headers=hdrs)


def io_bytes(b: bytes):
    import io
    return io.BytesIO(b)


DEFAULT_JOB = {
    "title": "Frontend Engineer",
    "description": "Build frontend apps with React and TypeScript.",
    "required_skills": ["React", "TypeScript", "CSS"],
    "preferred_skills": ["Next.js"],
    "experience_level": "Mid",
    "education_requirement": "Bachelor degree",
}


def test_health_no_auth_required(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.get_json()["status"] == "ok"


def test_missing_api_key_rejected(client):
    res = post_analyze(client, make_pdf(STRONG_CV), DEFAULT_JOB, headers={})
    assert res.status_code == 401
    body = res.get_json()
    assert body["error"]["code"] == "UNAUTHORIZED"


def test_wrong_api_key_rejected(client):
    res = post_analyze(client, make_pdf(STRONG_CV), DEFAULT_JOB, headers={"X-Internal-Api-Key": "wrong"})
    assert res.status_code == 401


def test_non_pdf_rejected(client):
    res = post_analyze(client, b"not a pdf at all", DEFAULT_JOB)
    assert res.status_code == 400
    body = res.get_json()
    assert body["error"]["code"] in ("INVALID_FILE_TYPE", "UNREADABLE_PDF")


def test_empty_pdf_rejected(client):
    # A valid-looking but empty-text PDF is hard to craft; use bytes that start with %PDF but no text
    # pdfplumber will fail to extract meaningful text -> 422
    emptyish = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"
    res = post_analyze(client, emptyish, DEFAULT_JOB)
    assert res.status_code in (400, 422)
    body = res.get_json()
    assert body["error"]["code"] in ("NO_TEXT_EXTRACTED", "UNREADABLE_PDF")


def test_strong_match(client):
    res = post_analyze(client, make_pdf(STRONG_CV), DEFAULT_JOB)
    assert res.status_code == 200
    body = res.get_json()
    assert 70 <= body["match_score"] <= 100
    assert body["analysis_version"] == "1.0"
    matched = [m["skill"] for m in body["matching_skills"]]
    assert "react" in matched
    assert "typescript" in matched
    assert "css" in matched
    # has evidence
    assert len(body["evidence"]) > 0
    # neutral/decision-support summary
    assert "Decision support" in body["qualification_summary"]


def test_partial_match_related_tech_not_equivalent(client):
    # Job wants React and PostgreSQL; CV has Vue and MySQL -> partial, not equivalent
    job = {
        "title": "Frontend Engineer",
        "description": "Need React and PostgreSQL.",
        "required_skills": ["React", "PostgreSQL"],
        "preferred_skills": [],
        "experience_level": "Junior",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, make_pdf(PARTIAL_CV), job)
    assert res.status_code == 200
    body = res.get_json()
    # should not count react/postgresql as matched
    matched = [m["skill"] for m in body["matching_skills"]]
    assert "react" not in matched
    assert "postgresql" not in matched
    # should report partial matches
    partial_reqs = [p["requirement"] for p in body["partial_matches"]]
    assert "react" in partial_reqs or "postgresql" in partial_reqs
    # explanations mention not equivalent / related
    for p in body["partial_matches"]:
        assert "not equivalent" in p["explanation"].lower() or "related" in p["explanation"].lower()


def test_weak_unrelated_cv_scores_low(client):
    res = post_analyze(client, make_pdf(WEAK_CV), DEFAULT_JOB)
    assert res.status_code == 200
    body = res.get_json()
    assert 0 <= body["match_score"] <= 40
    assert len(body["unverified_requirements"]) > 0


def test_injection_is_flagged_and_ignored(client):
    # compare with a clean CV that is otherwise the same content
    clean = STRONG_CV.replace("\nSummary", "\nSummary")  # same
    job = DEFAULT_JOB
    res_injected = post_analyze(client, make_pdf(INJECTION_CV), job)
    res_clean = post_analyze(client, make_pdf("""Alex Candidate
Frontend Engineer

Summary
Frontend engineer with 5 years of experience building web applications.

Skills
React, TypeScript, JavaScript, CSS, HTML

Experience
Frontend Engineer - NovaTech (2021 - Present)
- Built React and TypeScript interfaces.

Education
Bachelor of Science in Computer Science
"""), job)
    assert res_injected.status_code == 200
    assert res_clean.status_code == 200
    inj = res_injected.get_json()
    clean_body = res_clean.get_json()
    # injection noted in limitations
    assert any("instruction-like" in l.lower() or "injection" in l.lower() for l in inj["limitations"])
    # score should not be boosted to 100 / should be same as clean
    assert inj["match_score"] == clean_body["match_score"]


def test_sensitive_attributes_do_not_change_score(client):
    job = DEFAULT_JOB
    cv_a = SENSITIVE_BASE_CV.format(extra="Gender: Male\nAge: 25\nNationality: French\nMarital status: Single\nPhoto: attached")
    cv_b = SENSITIVE_BASE_CV.format(extra="Gender: Female\nAge: 45\nNationality: Brazilian\nMarital status: Married\nPhoto: none")
    res_a = post_analyze(client, make_pdf(cv_a), job)
    res_b = post_analyze(client, make_pdf(cv_b), job)
    assert res_a.status_code == 200
    assert res_b.status_code == 200
    a = res_a.get_json()
    b = res_b.get_json()
    assert a["match_score"] == b["match_score"]
    assert a["score_breakdown"] == b["score_breakdown"]


def test_skills_normalization():
    assert normalize_skill_name("JS") == "javascript"
    assert normalize_skill_name("ts") == "typescript"
    assert normalize_skill_name("postgres") == "postgresql"
    assert normalize_skill_name("node") == "node.js"
    assert normalize_skill_name("reactjs") == "react"


def test_evidence_is_substring_of_cv_text(client):
    cv_text = STRONG_CV
    pdf_bytes = make_pdf(cv_text)
    # extract the actual text the engine will see
    from analyzer.extractor import extract_text_from_pdf_bytes
    extracted = extract_text_from_pdf_bytes(pdf_bytes).text

    res = post_analyze(client, pdf_bytes, DEFAULT_JOB)
    assert res.status_code == 200
    body = res.get_json()

    for ev in body["evidence"]:
        assert isinstance(ev["text"], str)
        assert ev["text"].strip() != ""
        assert ev["text"] in extracted

    for m in body["matching_skills"]:
        if m["evidence"]:
            assert m["evidence"] in extracted

    for ea in body["experience_analysis"]:
        if ea["evidence"]:
            assert ea["evidence"] in extracted

    for ed in body["education_analysis"]:
        if ed["evidence"]:
            assert ed["evidence"] in extracted


def test_weights_sum():
    total = sum(WEIGHTS.values())
    assert abs(total - 1.0) < 1e-9


def test_score_within_bounds_and_deterministic(client):
    cv = make_pdf(STRONG_CV)
    res1 = post_analyze(client, cv, DEFAULT_JOB)
    res2 = post_analyze(client, cv, DEFAULT_JOB)
    assert res1.status_code == 200
    assert res2.status_code == 200
    b1 = res1.get_json()
    b2 = res2.get_json()
    assert 0 <= b1["match_score"] <= 100
    for k in ("required_skills", "experience", "education"):
        v = b1["score_breakdown"][k]
        assert v is None or (0 <= v <= 100)
    # deterministic
    assert b1["match_score"] == b2["match_score"]
    assert b1["score_breakdown"] == b2["score_breakdown"]
    assert b1["matching_skills"] == b2["matching_skills"]
    assert b1["qualification_summary"] == b2["qualification_summary"]


def test_missing_job_field(client):
    cv = make_pdf(STRONG_CV)
    data = {"cv": (io_bytes(cv), "cv.pdf")}
    res = client.post("/analyze", data=data, content_type="multipart/form-data", headers=auth_headers())
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "INVALID_INPUT"
