import json, io, os
import pytest
os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")
from app import app
from tests.helpers import make_pdf

@pytest.fixture()
def client():
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c

def auth_headers():
    return {"X-Internal-Api-Key": "test-internal-key"}

def post_analyze(client, cv_text, job):
    data = {"cv": (io.BytesIO(make_pdf(cv_text)), "cv.pdf"), "job": json.dumps(job)}
    return client.post("/analyze", data=data, content_type="multipart/form-data", headers=auth_headers())


def test_bachelor_degree_verification(client):
    cv = """Camille Durand
Profil
Developpeuse web junior.

Compétences
JavaScript, React, HTML, CSS

Expérience
Stagiaire Développeuse Web - Agence Digitale (2023 - 2024)
- Développement d'interfaces React.

Formation
Licence Informatique - Université de Lyon (2020 - 2023)
"""
    job = {
        "title": "Frontend Developer",
        "description": "React frontend",
        "required_skills": ["React"],
        "preferred_skills": [],
        "experience_level": "Junior",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, cv, job)
    assert res.status_code == 200
    body = res.get_json()
    edu = body["education_analysis"][0]
    assert edu["status"] == "matched"
    assert "licence" in edu["evidence"].lower() or "bachelor" in edu["evidence"].lower()
    assert body["score_breakdown"]["education"] == 100


def test_training_not_classified_as_bachelor_without_evidence(client):
    cv = """Nadia Benali
Profil
En reconversion vers le numérique.

Compétences
HTML, CSS

Expérience
Assistante administrative - OfficePlus (2019 - 2022)
- Gestion administrative.

Formation
Formation Développement Web (en cours) - Centre de formation
"""
    job = {
        "title": "Frontend Developer",
        "description": "React frontend",
        "required_skills": ["React"],
        "preferred_skills": [],
        "experience_level": "Junior",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, cv, job)
    assert res.status_code == 200
    body = res.get_json()
    edu = body["education_analysis"][0]
    # Must NOT be confidently matched as a Bachelor degree
    assert edu["status"] in ("partial", "unverified")
    assert body["score_breakdown"]["education"] != 100


def test_missing_experience_dates_unverified(client):
    cv = """Pierre Martin
Compétences
Python, Django, PostgreSQL

Expérience
Développeur Backend - Société X
- Développement d'API avec Python et Django.

Formation
Licence Informatique
"""
    job = {
        "title": "Backend Developer",
        "description": "Python Django",
        "required_skills": ["Python", "Django"],
        "preferred_skills": [],
        "experience_level": "Mid",
        "education_requirement": "Bachelor degree",
    }
    res = post_analyze(client, cv, job)
    assert res.status_code == 200
    body = res.get_json()
    exp = body["experience_analysis"][0]
    # no reliable dates/years => unverified, not fabricated
    assert exp["status"] == "unverified"
    assert exp["detected_years"] is None
    assert body["score_breakdown"]["experience"] is None


def test_multiple_employment_periods_summed(client):
    cv = """Sophie Laurent
Compétences
Python, Flask, SQL

Expérience
Développeur Backend - Alpha (2018 - 2020)
- API Python Flask

Développeur Backend - Beta (2020 - 2023)
- Services Python SQL

Formation
Master Informatique
"""
    job = {
        "title": "Backend Developer",
        "description": "Python Flask SQL",
        "required_skills": ["Python", "Flask"],
        "preferred_skills": [],
        "experience_level": "Mid",
        "education_requirement": "Master degree",
    }
    res = post_analyze(client, cv, job)
    assert res.status_code == 200
    body = res.get_json()
    exp = body["experience_analysis"][0]
    assert exp["status"] == "matched"
    assert exp["detected_years"] is not None
    assert exp["detected_years"] >= 4.5
    assert body["score_breakdown"]["experience"] == 100


def test_multipage_pdf_handled(client):
    from fpdf import FPDF
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=10)
    pdf.add_page()
    pdf.set_font("Helvetica", size=11)
    pdf.multi_cell(w=190, h=6, text="Marie Leroy\n\nCompetences\nPython, Django, SQL\n")
    pdf.add_page()
    pdf.set_font("Helvetica", size=11)
    pdf.multi_cell(w=190, h=6, text="Experience\nDeveloppeuse Backend - WebCo (2020 - 2024)\n- API Python Django\n\nFormation\nLicence Informatique")
    pdf_bytes = bytes(pdf.output())

    job = {
        "title": "Backend Developer",
        "description": "Python Django",
        "required_skills": ["Python", "Django"],
        "preferred_skills": [],
        "experience_level": "Mid",
        "education_requirement": "Bachelor degree",
    }
    data = {"cv": (io.BytesIO(pdf_bytes), "cv.pdf"), "job": json.dumps(job)}
    res = client.post("/analyze", data=data, content_type="multipart/form-data", headers=auth_headers())
    assert res.status_code == 200
    body = res.get_json()
    matched = [m["skill"] for m in body["matching_skills"]]
    assert "python" in matched
    assert "django" in matched
    assert body["score_breakdown"]["experience"] == 100


def test_api_response_compatibility_fields(client):
    cv = """Jean Dupont
Compétences
Python, Flask
Expérience
Développeur Backend - TechCorp (2021 - 2024)
- Développement Python Flask
Formation
Licence Informatique
"""
    job = {"title":"Backend Developer","description":"Python Flask","required_skills":["Python"],"preferred_skills":["Flask"],"experience_level":"Mid","education_requirement":"Bachelor degree"}
    res = post_analyze(client, cv, job)
    assert res.status_code == 200
    body = res.get_json()
    # Contract fields preserved
    for key in ["match_score","matching_skills","partial_matches","unverified_requirements","education_analysis","experience_analysis","score_breakdown","evidence","strengths","limitations","qualification_summary","analysis_version"]:
        assert key in body
    assert isinstance(body["match_score"], int)
    assert isinstance(body["matching_skills"], list)
    assert isinstance(body["partial_matches"], list)
    assert isinstance(body["unverified_requirements"], list)
    assert isinstance(body["education_analysis"], list)
    assert isinstance(body["experience_analysis"], list)
    assert isinstance(body["strengths"], list)
    assert isinstance(body["limitations"], list)
    assert isinstance(body["evidence"], list)
    assert isinstance(body["score_breakdown"], dict)
    for k in ["required_skills","experience","education"]:
        assert k in body["score_breakdown"]


def test_score_consistency_reproducible(client):
    cv = """Alice
Skills
Python, Flask, PostgreSQL
Experience
Backend Developer - Acme (2020 - 2024)
- Built APIs with Python and Flask
Education
Bachelor of Computer Science
"""
    job = {"title":"Backend Developer","description":"Python Flask PostgreSQL","required_skills":["Python","Flask","PostgreSQL"],"preferred_skills":[],"experience_level":"Mid","education_requirement":"Bachelor degree"}
    r1 = post_analyze(client, cv, job).get_json()
    r2 = post_analyze(client, cv, job).get_json()
    assert r1["match_score"] == r2["match_score"]
    assert r1["score_breakdown"] == r2["score_breakdown"]
    # recomputable from breakdown (no preferred bonus in this case)
    from config import WEIGHTS
    sb = r1["score_breakdown"]
    raw = sb["required_skills"]*WEIGHTS["required_skills"] + sb["experience"]*WEIGHTS["experience"] + sb["education"]*WEIGHTS["education"]
    assert r1["match_score"] == round(raw)
