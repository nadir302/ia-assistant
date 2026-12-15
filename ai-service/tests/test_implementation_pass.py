"""Implementation pass tests: JD analysis, domains, experience depth,
contradictions, evidence categories, cert/lang rows, responsibility relations.
Scoring invariants must remain unchanged throughout.
"""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.job_description import analyze_job_description  # noqa: E402
from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

EDU = "\nEducation\nBachelor of Science in Computer Science\nUniversity of Paris, 2019\n"


def test_jd_analysis_en_prompt_example():
    text = (
        "We are looking for a Web Developer with strong JavaScript and React skills, "
        "experience developing REST APIs, knowledge of databases, and at least two years "
        "of relevant professional experience."
    )
    draft = analyze_job_description(text)
    assert "Web Developer" in draft["detected_title"]
    req = {s["skill"] for s in draft["required_skills"]}
    assert {"javascript", "react", "rest api"} <= req
    assert draft["min_experience_years"] == 2
    assert draft["domain"] == "web_development"
    assert all(s["evidence"] for s in draft["required_skills"])


def test_jd_analysis_fr_preferred_and_certifications():
    text = """Nous cherchons un développeur backend Python senior.
Compétences requises : Python, SQL, PostgreSQL, API REST.
Compétences souhaitées : Docker.
Au moins 3 ans d'expérience. Diplôme Master souhaité.
Certification AWS Certified appréciée.
Responsabilités :
- Développer et maintenir des API backend
- Intégrer PostgreSQL
Langues : Français, Anglais."""
    draft = analyze_job_description(text)
    req = {s["skill"] for s in draft["required_skills"]}
    pref = {s["skill"] for s in draft["preferred_skills"]}
    assert {"python", "postgresql"} <= req
    assert "docker" in pref
    assert draft["min_experience_years"] == 3
    assert draft["education_requirement"] == "Master"
    assert any("AWS" in c["name"] for c in draft["certifications"])
    assert {l["name"] for l in draft["languages"]} >= {"Français", "Anglais"}
    assert any("API backend" in r for r in draft["responsibilities"])


def test_jd_endpoint_requires_key():
    from app import app
    client = app.test_client()
    no_key = client.post("/analyze-job-description", json={"description": "Looking for a Python developer"})
    assert no_key.status_code == 401
    ok = client.post(
        "/analyze-job-description",
        json={"description": "Looking for a Python developer with SQL"},
        headers={"X-Internal-Api-Key": "test-internal-key"},
    )
    assert ok.status_code == 200
    assert ok.get_json()["detected_title"]


def test_multi_domain_candidate_and_python_contexts():
    cv = """Jane Doe
Frontend Engineer

Skills
React, Python

Experience
Frontend Engineer - SoftCo (2019 - 2022)
- Built React web applications.
Technicien de maintenance - UsineNord (2015 - 2019)
- Maintenance industrielle des équipements de production.

Projects
Sales forecasting dashboard
Built a Pandas forecasting model in Python for sales data.
""" + EDU
    job = JobInput(title="Web Developer", description="Build web apps",
                   required_skills=["react", "python"], experience_level="", education_requirement="")
    result = analyze_cv_text(cv, job)
    domains = {d.domain_key: d.strength for d in result.candidate_domains}
    assert domains.get("web_development") == "strong"
    assert "industrial_maintenance" in domains
    # Python used in a data project AND declared: contexts come from use.
    py = next((m for m in result.matching_skills if m.skill == "python"), None)
    assert py is not None
    assert py.contexts  # backed by project/role use, not declaration alone


def test_context_distinguishes_web_vs_maintenance_backgrounds():
    cv_web = """Jane Doe
Web Developer

Skills
SQL

Experience
Backend Developer - SoftCo (2020 - 2024)
- Built REST APIs with Python and PostgreSQL.
""" + EDU
    cv_maint = """Jane Doe
Technicien de maintenance

Skills
SQL

Experience
Technicien de maintenance - UsineNord (2020 - 2024)
- Maintenance des équipements électriques et automatismes.
""" + EDU
    job = JobInput(title="Backend Developer", description="REST APIs in Python with PostgreSQL",
                   required_skills=["sql"], experience_level="", education_requirement="")
    web = analyze_cv_text(cv_web, job)
    maint = analyze_cv_text(cv_maint, job)
    assert web.target_domain == "Web Development" or web.candidate_domains[0].domain_key == "web_development"
    assert any(d.domain_key == "industrial_maintenance" for d in maint.candidate_domains)
    assert "align" in maint.domain_alignment.lower() or "secondary" in maint.domain_alignment.lower() or "no direct" in maint.domain_alignment.lower()


def test_experience_depth_responsibilities_types_management_progression():
    cv = """Jane Doe
Senior Developer

Skills
React

Experience
Junior Developer - SoftCo (2018 - 2020)
- Fixed bugs in the web app
- Wrote unit tests
Stagiaire Développeur - DataCo (2017 - 2018)
- Assisted the data team
Senior Developer - SoftCo (2020 - 2023)
- Led the React migration
- Managed a team of 4 developers
Technical Lead - SoftCo (2023 - Present)
- Mentored engineers and reviewed architecture
""" + EDU
    job = JobInput(title="Senior Developer", description="", required_skills=["react"],
                   experience_level="Senior", education_requirement="")
    result = analyze_cv_text(cv, job)
    by_title = {r.title: r for r in result.experience_roles}
    assert "Fixed bugs in the web app" in by_title["Junior Developer"].responsibilities
    assert by_title["Stagiaire Développeur"].employment_type == "internship"
    assert by_title["Senior Developer"].management_evidence
    hints = [(p.title, p.seniority_hint) for p in result.career_progression]
    assert ("Junior Developer", "junior") in hints
    assert ("Senior Developer", "senior+") in hints


def test_skill_contradiction_is_conflicting_not_matched():
    cv = """Jane Doe
Developer

Skills
Java

Experience
Developer - SoftCo (2020 - 2024)
- Built internal tools.

Projects
Legacy migration
The legacy Java system was forbidden; I have never used Java in any project.
""" + EDU
    job = JobInput(title="Developer", description="", required_skills=["java"],
                   experience_level="", education_requirement="")
    result = analyze_cv_text(cv, job)
    row = next(e for e in result.requirements_report if e.requirement == "java")
    assert row.unified_status == "CONFLICTING_EVIDENCE"
    assert row.status == "partial"
    assert result.score_breakdown.required_skills == 0
    assert any("java" in c.lower() for c in result.contradictions)
    assert not any(m.skill == "java" for m in result.matching_skills)


def test_negated_only_is_not_a_contradiction():
    cv = """Jane Doe
Developer

Skills
Python

Experience
Developer - SoftCo (2020 - 2024)
- Built web apps. No experience with Java.
""" + EDU
    job = JobInput(title="Developer", description="", required_skills=["java"],
                   experience_level="", education_requirement="")
    result = analyze_cv_text(cv, job)
    row = next(e for e in result.requirements_report if e.requirement == "java")
    assert row.unified_status == "NO_EVIDENCE"
    assert not any("java" in c.lower() for c in result.contradictions)


def test_overlapping_employments_flagged():
    cv = """Jane Doe
Developer

Skills
React

Experience
Developer - SoftCo (2020 - 2024)
- Built React apps.
Consultant - DataCo (2022 - 2025)
- Consulting work on React platforms.
""" + EDU
    job = JobInput(title="Developer", description="", required_skills=["react"],
                   experience_level="", education_requirement="")
    result = analyze_cv_text(cv, job)
    assert any("overlap" in c.lower() for c in result.contradictions)


def test_evidence_categories_declared_project_experience():
    cv_listed = """Jane Doe
Cook

Skills
Python

Experience
Cook - Bistro (2019 - 2024)
- Prepared meals daily.
""" + EDU
    r1 = analyze_cv_text(cv_listed, JobInput(title="Dev", description="", required_skills=["python"],
                                             experience_level="", education_requirement=""))
    assert r1.matching_skills[0].evidence_category == "DECLARED"

    cv_proj = """Jane Doe
Developer

Skills
Git

Experience
Developer - SoftCo (2020 - 2024)
- Built web apps.

Projects
Shop deployment
Deployed the application using Docker.
""" + EDU
    r2 = analyze_cv_text(cv_proj, JobInput(title="Dev", description="", required_skills=["docker"],
                                           experience_level="", education_requirement=""))
    assert r2.matching_skills[0].evidence_category == "PROJECT_DEMONSTRATED"

    cv_exp = """Jane Doe
Frontend Engineer

Experience
Frontend Engineer - SoftCo (2020 - 2024)
- Built React and TypeScript applications.
""" + EDU
    r3 = analyze_cv_text(cv_exp, JobInput(title="Frontend Engineer", description="", required_skills=["react"],
                                          experience_level="", education_requirement=""))
    assert r3.matching_skills[0].evidence_category == "EXPERIENCE_DEMONSTRATED"


def test_certification_language_rows_zero_points():
    cv = """Jane Doe
Cloud Engineer

Skills
Python

Experience
Cloud Engineer - DataCo (2020 - 2024)
- Built cloud services in Python.

Certifications
AWS Certified Cloud Practitioner

Languages
English, French
""" + EDU
    base = JobInput(title="Cloud Engineer", description="", required_skills=["python"],
                    experience_level="Mid", education_requirement="Bachelor degree")
    with_criteria = JobInput(title="Cloud Engineer", description="", required_skills=["python"],
                             experience_level="Mid", education_requirement="Bachelor degree",
                             certifications=["AWS Certified"], languages=["French", "Spanish"])
    r_base = analyze_cv_text(cv, base)
    r_crit = analyze_cv_text(cv, with_criteria)
    # Scoring must be identical: cert/language rows are display-only.
    assert r_crit.match_score == r_base.match_score
    assert r_crit.score_breakdown == r_base.score_breakdown
    rows = {e.requirement: e for e in r_crit.requirements_report if e.category in ("certification", "language")}
    assert rows["Certification: AWS Certified"].unified_status == "MATCH"
    assert rows["Language: French"].unified_status == "MATCH"
    assert rows["Language: Spanish"].unified_status == "NO_EVIDENCE"


def test_responsibility_relation_related_evidence():
    cv = """Jane Doe
Backend Developer

Skills
Python

Experience
Backend Developer - SoftCo (2020 - 2024)
- Built REST APIs with FastAPI and maintained backend applications integrated with PostgreSQL
""" + EDU
    job = JobInput(
        title="Backend Developer", description="", required_skills=["python"],
        experience_level="", education_requirement="",
        responsibilities=["Develop and maintain backend REST APIs using Python"],
    )
    result = analyze_cv_text(cv, job)
    assert result.responsibility_matches, "expected a related responsibility evidence row"
    m = result.responsibility_matches[0]
    assert m.match_type == "related"
    assert "REST APIs" in m.evidence or "FastAPI" in m.evidence


def test_domain_does_not_change_score():
    cv = """Jane Doe
Frontend Engineer

Skills
React, TypeScript

Experience
Frontend Engineer - SoftCo (2020 - 2024)
- Built React and TypeScript apps.
""" + EDU
    plain = analyze_cv_text(cv, JobInput(title="Frontend Engineer", description="React apps",
                                         required_skills=["react", "typescript"], experience_level="Mid",
                                         education_requirement="Bachelor degree"))
    assert plain.match_score == 100
    assert plain.candidate_domains and plain.candidate_domains[0].strength == "strong"
    assert plain.target_domain is not None
