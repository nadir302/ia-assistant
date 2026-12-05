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


def test_relevant_python_evidence_is_accepted(client):
    cv = """Jean Dupont
Competences
Python, SQL

Experience professionnelle
Developpeur Backend - TechCorp (2021 - 2024)
- Developpement d'applications avec Python et Flask.

Formation
Licence Informatique
"""
    job = {"title":"Backend Developer","description":"Python backend","required_skills":["Python"],"preferred_skills":[],"experience_level":"Mid","education_requirement":"Bachelor degree"}
    res = post_analyze(client, cv, job)
    assert res.status_code == 200
    body = res.get_json()
    skills = [m["skill"] for m in body["matching_skills"]]
    assert "python" in skills
    py = [m for m in body["matching_skills"] if m["skill"]=="python"][0]
    assert py["evidence"]
    assert "python" in py["evidence"].lower()
    assert py["confidence"] in ("high","medium")
    # must not be fabrication text
    assert "fabrication" not in py["evidence"].lower()


def test_irrelevant_python_keyword_is_not_verified(client):
    cv = """Jean Dupont
Competences
Communication, Excel

Experience professionnelle
Technicien maintenance mecanique - UsinePro (2020 - 2023)
- Fabrication de pieces mecaniques sur mesure a l'aide de tours. Python
- Controle qualite des pieces produites

Formation
BTS Maintenance
"""
    job = {"title":"Backend Developer","description":"Python backend","required_skills":["Python"],"preferred_skills":[],"experience_level":"Mid","education_requirement":"Bachelor degree"}
    res = post_analyze(client, cv, job)
    assert res.status_code == 200
    body = res.get_json()
    skills = [m["skill"] for m in body["matching_skills"]]
    assert "python" not in skills
    # should be unverified
    unverified = [u["requirement"] for u in body["unverified_requirements"]]
    assert "python" in unverified


def test_postgresql_relevant_evidence_and_missing_docker(client):
    cv = """Alice Martin
Skills
Python, PostgreSQL, Git

Experience
Backend Developer - DataCorp (2020 - 2024)
- Built APIs with Python and PostgreSQL

Education
Bachelor of Computer Science
"""
    job = {"title":"Backend Developer","description":"Python PostgreSQL Docker","required_skills":["Python","PostgreSQL","Docker"],"preferred_skills":[],"experience_level":"Mid","education_requirement":"Bachelor degree"}
    res = post_analyze(client, cv, job)
    assert res.status_code == 200
    body = res.get_json()
    matched = [m["skill"] for m in body["matching_skills"]]
    assert "python" in matched
    assert "postgresql" in matched
    assert "docker" not in matched
    unverified = [u["requirement"] for u in body["unverified_requirements"]]
    assert "docker" in unverified
