import json
import io
import os

import pytest

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from app import app  # noqa: E402
from analyzer.extractor import extract_text_from_pdf_bytes  # noqa: E402
from tests.helpers import make_pdf  # noqa: E402


@pytest.fixture()
def client():
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


def auth_headers():
    return {"X-Internal-Api-Key": "test-internal-key"}


def post_analyze(client, cv_bytes, job, headers=None, filename="cv.pdf"):
    data = {"cv": (io.BytesIO(cv_bytes), filename), "job": json.dumps(job)}
    hdrs = auth_headers() if headers is None else headers
    return client.post("/analyze", data=data, content_type="multipart/form-data", headers=hdrs)


def make_two_column_french_pdf() -> bytes:
    """Generate a simple two-column French CV PDF."""
    from fpdf import FPDF
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=10)
    pdf.add_page()
    pdf.set_font("Helvetica", size=10)

    # Full-width header
    pdf.set_xy(10, 10)
    pdf.multi_cell(w=190, h=5, text="Jean Dupont\nDéveloppeur Backend\nEmail: jean.dupont@example.com\n")

    left_x = 10
    right_x = 110
    y = 35
    col_w = 90
    right_w = 90

    left_lines = [
        "COMPÉTENCES",
        "Python, Flask, SQL, PostgreSQL, Docker, Git",
        "Node.js, REST API",
        "",
        "LANGUES",
        "Français (natif)",
        "Anglais (professionnel)",
        "",
        "FORMATION",
        "Licence Informatique",
        "Université de Lyon 2018 - 2021",
    ]
    right_lines = [
        "EXPÉRIENCE PROFESSIONNELLE",
        "Développeur Backend - TechCorp (2021 - 2024)",
        "- Développement d'API REST avec Python et Flask",
        "- Base de données PostgreSQL et SQL",
        "- Docker et Git pour le déploiement",
        "",
        "STAGE",
        "Stagiaire Développeur - WebAgency (2020 - 2021)",
        "- Maintenance application Node.js",
        "",
        "PROJETS",
        "Application de gestion avec Python",
    ]

    # Render left column
    pdf.set_xy(left_x, y)
    for line in left_lines:
        pdf.set_x(left_x)
        pdf.multi_cell(w=col_w, h=5, text=line.encode("latin-1", "replace").decode("latin-1"))

    # Render right column
    pdf.set_xy(right_x, y)
    for line in right_lines:
        pdf.set_x(right_x)
        pdf.multi_cell(w=right_w, h=5, text=line.encode("latin-1", "replace").decode("latin-1"))

    return bytes(pdf.output())


CAREER_CHANGER_CV = """Pierre Martin
Email: pierre@example.com

FORMATION
Diplome Maintenance Mecanique
2016 - 2018
Formation Developpeur Web (bootcamp) - en cours

EXPERIENCE
Technicien maintenance mecanique - UsinePro (2019 - 2022)
- Maintenance des machines industrielles
- Reparation hydraulique et mecanique

COMPETENCES
HTML, CSS, JavaScript (notions)

LANGUES
Francais
"""

BACKEND_4Y_CV = """Sarah Developer
Backend Engineer

Summary
Backend engineer with strong API and database experience.

Skills
Python, Flask, PostgreSQL, Docker, REST API, Git

Experience
Backend Developer - DataCorp (2020 - 2024)
- Built REST APIs with Python and Flask
- Designed PostgreSQL schemas and optimized SQL queries
- Deployed services with Docker

Education
Bachelor of Science in Computer Science
"""

OVERLAP_CV = """Overlap Person
Software Engineer

Skills
Python, Django, PostgreSQL

Experience
Backend Developer - CompanyA (2020 - 2023)
- Built APIs with Python and Django
Backend Developer - CompanyB (2022 - 2024)
- Worked on PostgreSQL and APIs (overlapping role)

Education
Bachelor degree
"""


def test_french_two_column_cv_extraction_and_scoring(client):
    pdf = make_two_column_french_pdf()
    extraction = extract_text_from_pdf_bytes(pdf)
    text = extraction.text
    # Should contain key content from both columns
    assert "COMP" in text.upper()  # competences
    assert "EXPERIENCE" in text.upper() or "EXPÉRIENCE".upper() in text.upper()
    assert "Python" in text
    assert "Docker" in text

    job = {
        "title": "Développeur Backend",
        "description": "Développement backend Python Flask PostgreSQL",
        "required_skills": ["Python", "Flask", "PostgreSQL"],
        "preferred_skills": ["Docker"],
        "experience_level": "Mid",
        "education_requirement": "Licence",
    }
    res = post_analyze(client, pdf, job)
    assert res.status_code == 200
    body = res.get_json()
    assert body["match_score"] >= 50
    matched = [m["skill"] for m in body["matching_skills"]]
    assert "python" in matched
    assert "flask" in matched
    assert "postgresql" in matched
    # French education should be recognized for Licence/bachelor
    edu = body["education_analysis"][0]
    assert edu["status"] in ("matched", "partial")


def test_career_changer_irrelevant_experience_not_matched(client):
    job = {
        "title": "Backend Developer",
        "description": "Build backend services with Node.js and SQL databases.",
        "required_skills": ["Node.js", "SQL", "REST API"],
        "preferred_skills": ["Docker"],
        "experience_level": "Mid",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, make_pdf(CAREER_CHANGER_CV), job)
    assert res.status_code == 200
    body = res.get_json()

    # Experience must NOT be matched
    exp_statuses = [e["status"] for e in body["experience_analysis"]]
    assert "matched" not in exp_statuses
    # Should be unverified / not related
    assert any(e["status"] == "unverified" for e in body["experience_analysis"])
    # Notes should mention not related / not counted / relevant
    notes = " ".join(e.get("note", "").lower() for e in body["experience_analysis"])
    assert ("not related" in notes) or ("not counted" in notes) or ("could not reliably detect relevant" in notes) or ("relevant" in notes)

    # Score should be lower than a falsely-matched score would be
    # (if experience was wrongly matched at 100, total would be much higher)
    assert body["score_breakdown"]["experience"] is None  # unverified -> null (no points)
    assert body["match_score"] < 70


def test_english_backend_4_years_experience_matched(client):
    job = {
        "title": "Backend Developer",
        "description": "Build REST APIs with Python and PostgreSQL.",
        "required_skills": ["Python", "PostgreSQL", "REST API"],
        "preferred_skills": ["Docker"],
        "experience_level": "Mid",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, make_pdf(BACKEND_4Y_CV), job)
    assert res.status_code == 200
    body = res.get_json()
    exp = body["experience_analysis"][0]
    assert exp["status"] == "matched"
    assert exp["detected_years"] is not None
    assert 3.5 <= exp["detected_years"] <= 4.5
    assert body["score_breakdown"]["experience"] == 100


def test_overlapping_date_ranges_not_double_counted(client):
    job = {
        "title": "Backend Developer",
        "description": "Python Django PostgreSQL APIs",
        "required_skills": ["Python", "Django"],
        "preferred_skills": [],
        "experience_level": "Senior",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, make_pdf(OVERLAP_CV), job)
    assert res.status_code == 200
    body = res.get_json()
    exp = body["experience_analysis"][0]
    assert exp["detected_years"] is not None
    # 2020-2023 and 2022-2024 overlap => merged 2020-2024 = 4 years, NOT 5
    assert exp["detected_years"] <= 4.5
    assert exp["detected_years"] >= 3.5


def test_evidence_snippets_short_contain_skill_and_are_substrings(client):
    pdf = make_pdf(BACKEND_4Y_CV)
    extracted = extract_text_from_pdf_bytes(pdf).text
    job = {
        "title": "Backend Developer",
        "description": "Build REST APIs with Python and PostgreSQL.",
        "required_skills": ["Python", "PostgreSQL", "REST API"],
        "preferred_skills": ["Docker"],
        "experience_level": "Mid",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, pdf, job)
    assert res.status_code == 200
    body = res.get_json()
    assert len(body["evidence"]) > 0
    for ev in body["evidence"]:
        txt = ev["text"]
        assert txt in extracted
        assert len(txt) <= 160
    for m in body["matching_skills"]:
        if m["evidence"]:
            assert m["evidence"] in extracted
            assert len(m["evidence"]) <= 160
            ev_low = m["evidence"].lower()
            skill = m["skill"].lower()
            token = skill.split()[0].split(".")[0]
            assert token in ev_low or skill in ev_low


def make_sidebar_pdf() -> bytes:
    """PDF with sidebar skills on left and experience text on right (same rows)."""
    from fpdf import FPDF
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=10)
    pdf.add_page()
    pdf.set_font("Helvetica", size=10)

    pdf.set_xy(10, 10)
    pdf.multi_cell(w=190, h=5, text="Jean Sidebar\nCandidat Backend\n")

    left_x = 10
    right_x = 110
    y = 30
    left_lines = [
        "COMPETENCES",
        "Python",
        "Flask",
        "SQL",
        "Docker",
    ]
    right_lines = [
        "EXPERIENCE PROFESSIONNELLE",
        "Technicien maintenance mecanique - UsinePro (2019 - 2022)",
        "Fabrication de pieces mecaniques sur mesure a l'aide de tours",
        "Reparation hydraulique et mecanique industrielle",
        "Developpeur Backend - TechCorp (2022 - 2024)",
        "Developpement API REST avec Python et Flask",
    ]
    pdf.set_xy(left_x, y)
    for line in left_lines:
        pdf.set_x(left_x)
        pdf.multi_cell(w=90, h=6, text=line)
    pdf.set_xy(right_x, y)
    for line in right_lines:
        pdf.set_x(right_x)
        pdf.multi_cell(w=90, h=6, text=line)
    return bytes(pdf.output())


def test_sidebar_evidence_does_not_mix_columns(client):
    pdf = make_sidebar_pdf()
    extracted = extract_text_from_pdf_bytes(pdf).text
    job = {
        "title": "Backend Developer",
        "description": "Python Flask SQL backend",
        "required_skills": ["Python", "Flask", "SQL"],
        "preferred_skills": [],
        "experience_level": "Mid",
        "education_requirement": "",
    }
    res = post_analyze(client, pdf, job)
    assert res.status_code == 200
    body = res.get_json()
    # No evidence snippet should contain mechanical-manufacturing words from the other column
    forbidden = ["fabrication", "pieces", "tours", "hydraulique", "mecanique", "mécanique", "pièces"]
    for m in body["matching_skills"]:
        ev = (m.get("evidence") or "").lower()
        for bad in forbidden:
            assert bad not in ev, f"evidence mixed columns: {m}"
        assert len(m.get("evidence") or "") <= 160


def test_unverified_component_breakdown_is_null():
    # Career changer case gives unverified experience and no education requirement? use explicit case
    # Education unspecified => null; irrelevant experience => null
    from analyzer.schemas import JobInput
    from scorer import analyze_cv_text
    cv = CAREER_CHANGER_CV
    job = JobInput(
        title="Backend Developer",
        description="Build backend services with Node.js and SQL databases.",
        required_skills=["Node.js", "SQL", "REST API"],
        preferred_skills=[],
        experience_level="Mid",
        education_requirement="",  # unspecified => null
    )
    result = analyze_cv_text(cv, job)
    # education unspecified -> null
    assert result.score_breakdown.education is None
    # no relevant experience -> null
    assert result.score_breakdown.experience is None
    # required skills is computed (numeric) even if 0 matched
    assert result.score_breakdown.required_skills is not None
    # final score should be based only on required skills weight
    # required skills matched 0/3 => 0, so score 0
    assert result.match_score == 0


def test_education_in_progress_scores_partial_25():
    from analyzer.schemas import JobInput
    from scorer import analyze_cv_text
    cv = """Jane Student
Skills
Python, Django

Experience
Intern Developer - Startup (2024 - 2025)
- Built APIs with Python

Education
Licence Informatique en cours - Universite de Paris (2024 - present)
"""
    job = JobInput(
        title="Backend Developer",
        description="Python developer",
        required_skills=["Python"],
        preferred_skills=[],
        experience_level="Junior",
        education_requirement="Bachelor degree",
    )
    result = analyze_cv_text(cv, job)
    edu = result.education_analysis[0]
    assert edu.status == "partial"
    assert result.score_breakdown.education == 25
    assert "in progress" in edu.note.lower() or "en cours" in edu.note.lower()



def make_tight_sidebar_pdf() -> bytes:
    """Narrow left sidebar + wide right column, very close gutter, French text.
    Reproduces layout where sidebar skill sits on same visual row as experience text.
    """
    from fpdf import FPDF
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=10)
    pdf.add_page()
    pdf.set_font("Helvetica", size=10)

    pdf.set_xy(10, 10)
    pdf.multi_cell(w=190, h=5, text="Jean Dupont\nTechnicien maintenance\n")

    # Narrow sidebar (left) and wide content (right), close gutter
    left_x = 10
    left_w = 45
    right_x = 70   # small gutter (~15pt between left end at 55 and right start at 70)
    right_w = 130
    y = 35

    left_lines = [
        "COMPETENCES",
        "Python",
        "SQL",
        "Excel",
        "Communication",
    ]
    right_lines = [
        "EXPERIENCE PROFESSIONNELLE",
        "Technicien maintenance mecanique - UsinePro (2019 - 2022)",
        "Fabrication de pieces mecaniques sur mesure a l'aide de tours, fraiseuses et",
        "Controle qualite des pieces produites sur machines conventionnelles",
        "Developpeur web stagiaire - WebAgency (2023 - 2024)",
        "Creation d'une application web avec Python et SQL",
    ]

    pdf.set_xy(left_x, y)
    for line in left_lines:
        pdf.set_x(left_x)
        pdf.multi_cell(w=left_w, h=6, text=line)

    pdf.set_xy(right_x, y)
    for line in right_lines:
        pdf.set_x(right_x)
        pdf.multi_cell(w=right_w, h=6, text=line)

    return bytes(pdf.output())


def test_tight_sidebar_no_column_mixing_and_cap_80(client):
    pdf = make_tight_sidebar_pdf()
    extracted = extract_text_from_pdf_bytes(pdf).text
    job = {
        "title": "Developpeur Backend",
        "description": "Backend Python SQL",
        "required_skills": ["Python", "SQL"],
        "preferred_skills": [],
        "experience_level": "Junior",
        "education_requirement": "",
    }
    res = post_analyze(client, pdf, job)
    assert res.status_code == 200
    body = res.get_json()

    forbidden = [
        "fabrication", "pieces", "pièces", "tours", "fraiseuses", "mecanique", "mécanique",
        "controle", "contrôle", "conventionnelles", "usinepro", "qualite", "qualité",
    ]
    assert len(body["matching_skills"]) > 0
    for m in body["matching_skills"]:
        ev = m.get("evidence") or ""
        assert ev in extracted
        assert len(ev) <= 80
        ev_low = ev.lower()
        skill = m["skill"].lower()
        token = skill.split()[0].split(".")[0]
        assert token in ev_low or skill in ev_low
        for bad in forbidden:
            assert bad not in ev_low, f"evidence mixed columns for {m['skill']}: {ev!r}"


def test_unrelated_experience_entries_are_deduped(client):
    cv = """Jean Martin
Competences
Python, SQL

Experience professionnelle
Technicien maintenance mecanique - UsinePro (2019 - 2021)
- Maintenance des machines

Operateur production - FactoryCo (2022 - 2023)
- Fabrication industrielle

Formation
BTS Maintenance
"""
    job = {
        "title": "Backend Developer",
        "description": "Python SQL backend",
        "required_skills": ["Python", "SQL"],
        "preferred_skills": [],
        "experience_level": "Mid",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, make_pdf(cv), job)
    assert res.status_code == 200
    body = res.get_json()
    exps = body["experience_analysis"]
    # unrelated roles should be merged into a single entry (no duplicates)
    unrelated = [e for e in exps if "not related to this role" in (e.get("note","").lower())]
    assert len(unrelated) == 1
    note = unrelated[0]["note"]
    assert "2019-2021" in note or "2019" in note
    assert "2022-2023" in note or "2022" in note
    assert sum(1 for e in exps if "not related to this role" in (e.get("note","").lower())) == 1
