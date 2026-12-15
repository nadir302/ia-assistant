"""V2 correction regression tests: education provenance, month-format role
segmentation, domain strength thresholds, confidence qualification.
All scoring invariants preserved (see test assertions on scores).
"""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402


# --- A. Education evidence ---------------------------------------------------

def test_job_title_alone_is_not_a_diploma():
    cv = """Jane Doe
TECHNICIEN DE MAINTENANCE INDUSTRIELLE

Experience
Technicien de Maintenance Industrielle (Freelance) - Casablanca (2023 - 2024)
- Reparation d'equipements electriques
"""
    job = JobInput(title="Technicien", description="", required_skills=[],
                   experience_level="", education_requirement="Technical diploma in Industrial Maintenance or equivalent")
    r = analyze_cv_text(cv, job)
    assert r.score_breakdown.education is None
    row = next(e for e in r.requirements_report if e.category == "education")
    assert row.unified_status != "MATCH"


def test_genuine_diploma_in_education_section_matches():
    cv = """Jane Doe
Technician

Experience
Technician - Factory (2020 - 2024)
- Maintained production lines

Education
BTS Maintenance Industrielle
Lycee Technique, 2019
"""
    job = JobInput(title="Technician", description="", required_skills=[],
                   experience_level="", education_requirement="bac+2")
    r = analyze_cv_text(cv, job)
    assert r.score_breakdown.education == 100
    row = next(e for e in r.requirements_report if e.category == "education")
    assert row.unified_status == "MATCH"


def test_multiple_diplomas_highest_wins():
    cv = """Jane Doe
Engineer

Experience
Engineer - SoftCo (2020 - 2024)
- Built systems

Education
Licence en informatique, Universite Paris, 2017
Master en informatique, Universite Paris, 2019
"""
    job = JobInput(title="Engineer", description="", required_skills=[],
                   experience_level="", education_requirement="Master")
    r = analyze_cv_text(cv, job)
    assert r.score_breakdown.education == 100


def test_certification_is_not_an_academic_diploma():
    cv = """Jane Doe
Engineer

Experience
Engineer - SoftCo (2020 - 2024)
- Built systems

Certifications
AWS Certified Cloud Practitioner
"""
    job = JobInput(title="Engineer", description="", required_skills=[],
                   experience_level="", education_requirement="Licence")
    r = analyze_cv_text(cv, job)
    row = next(e for e in r.requirements_report if e.category == "education")
    assert row.unified_status != "MATCH"
    assert r.score_breakdown.education in (None, 50)


def test_ambiguous_education_is_partial_not_matched():
    cv = """Jane Doe
Technician

Experience
Technician - Factory (2020 - 2024)
- Maintained lines

Education
Formation continue en maintenance industrielle
"""
    job = JobInput(title="Technician", description="", required_skills=[],
                   experience_level="", education_requirement="Licence")
    r = analyze_cv_text(cv, job)
    row = next(e for e in r.requirements_report if e.category == "education")
    assert row.unified_status == "PARTIAL_MATCH"
    assert r.score_breakdown.education == 50


# --- B. Role segmentation ----------------------------------------------------

def test_month_format_roles_are_separated_fr_en():
    cv = """Jane Doe
Technicien

Experience
Technicien Polyvalent - Newrest Jan 2026 - Avr 2026
- Maintenance technique quotidienne
Technicien de Maintenance Industrielle (Freelance) - Casablanca, Maroc 2023 - 2024
- Reparation d'equipements electriques
Technicien de Maintenance Industrielle - Alfa Maintenance Fev 2020 - Fev 2022
- Diagnostic et reparation de machines
Backend Developer - SoftCo Jan 2019 - Apr 2020
- Built REST APIs
"""
    job = JobInput(title="Technician", description="", required_skills=["react"],
                   experience_level="", education_requirement="")
    r = analyze_cv_text(cv, job)
    titles = [x.title for x in r.experience_roles]
    companies = [x.company for x in r.experience_roles]
    assert len(r.experience_roles) >= 4, titles
    assert any("Newrest" in c for c in companies)
    assert any("Alfa" in c for c in companies)
    assert any("SoftCo" in c for c in companies)


def test_year_only_roles_preserved_and_current_role():
    cv = """Jane Doe
Developer

Experience
Developer - SoftCo (2023 - 2024)
- Built apps
Senior Developer - DataCo (2024 - Present)
- Leading development
"""
    job = JobInput(title="Developer", description="", required_skills=["react"],
                   experience_level="Senior", education_requirement="")
    r = analyze_cv_text(cv, job)
    assert len(r.experience_roles) == 2
    first, second = r.experience_roles[0], r.experience_roles[1]
    assert (first.start_year, first.end_year) == (2023, 2024)
    assert second.currently_employed is True


def test_overlapping_roles_not_double_counted_relevant_years():
    cv = """Jane Doe
Frontend Engineer

Skills
React

Experience
Frontend Engineer - SoftCo (2022 - 2025)
- Built React apps as employee
Consultant Frontend - DataCo (2023 - 2024)
- React consulting freelance missions
"""
    job = JobInput(title="Frontend Engineer", description="React apps", required_skills=["react"],
                   experience_level="Senior", education_requirement="")
    r = analyze_cv_text(cv, job)
    assert len(r.experience_roles) == 2
    detected = r.experience_analysis[0].detected_years
    assert detected is not None and detected <= 4.0  # 2022-2025 merged, not 3+2


def test_role_header_without_dates_on_same_line_still_splits():
    cv = """Jane Doe
Technician

Experience
Technician - SoftCo (2020 - 2024)
- Maintained production lines
- Repaired electrical equipment
Technicien de Maintenance - Alfa Maintenance
Fev 2020 - Fev 2022
- Diagnostic de pannes
"""
    r = analyze_cv_text(cv, JobInput(title="Technician", description="", required_skills=["react"],
                                     experience_level="", education_requirement=""))
    titles = [x.title for x in r.experience_roles]
    assert len(r.experience_roles) == 2, titles
    assert any(x.start_year == 2020 for x in r.experience_roles)


def test_role_without_dates_is_insufficient_info():
    cv = """Jane Doe
Developer

Experience
Developer - SoftCo
- Built apps
"""
    r = analyze_cv_text(cv, JobInput(title="Developer", description="", required_skills=["react"],
                                     experience_level="", education_requirement=""))
    assert r.experience_roles and r.experience_roles[0].relevance == "insufficient_info"
    assert r.experience_roles[0].duration_years is None


# --- C. Domain strength thresholds -------------------------------------------

def test_industrial_safety_alone_is_not_cybersecurity_strong():
    cv = """Jane Doe
Technicien de maintenance

Experience
Technicien de maintenance - UsineNord (2020 - 2024)
- Respect des procédures de sécurité et maintenance des équipements
"""
    r = analyze_cv_text(cv, JobInput(title="Technician", description="", required_skills=[],
                                     experience_level="", education_requirement=""))
    cyber = next((d for d in r.candidate_domains if d.domain_key == "cybersecurity"), None)
    assert cyber is None or cyber.strength != "strong"


def test_single_ambiguous_keyword_not_strong():
    cv = """Jane Doe
Technicien

Experience
Technicien - UsineNord (2020 - 2024)
- Travail en securite des equipements
"""
    r = analyze_cv_text(cv, JobInput(title="Technician", description="", required_skills=[],
                                     experience_level="", education_requirement=""))
    strong = [d.domain for d in r.candidate_domains if d.strength == "strong"]
    assert "Cybersecurity" not in strong


def test_multiple_signals_make_strong_domain():
    cv = """Jane Doe
Technicien de maintenance industrielle

Skills
Linux

Experience
Technicien de maintenance - UsineNord (2019 - 2024)
- Maintenance industrielle des equipements de production
- Diagnostic de pannes et reparation de machines
"""
    r = analyze_cv_text(cv, JobInput(title="Technician", description="", required_skills=[],
                                     experience_level="", education_requirement=""))
    maint = next((d for d in r.candidate_domains if d.domain_key == "industrial_maintenance"), None)
    assert maint is not None and maint.strength == "strong"


def test_declared_only_domain_is_weak():
    cv = """Jane Doe
Analyst

Skills
Python, Pandas

Experience
Analyst - DataCo (2022 - 2024)
- Reporting and dashboards
"""
    r = analyze_cv_text(cv, JobInput(title="Analyst", description="", required_skills=[],
                                     experience_level="", education_requirement=""))
    ds = next((d for d in r.candidate_domains if d.domain_key == "data_science"), None)
    assert ds is not None and ds.strength in ("weak", "moderate")
    assert ds.strength != "strong"


# --- D. Confidence qualification ---------------------------------------------

FULL_CV = """Jane Doe
Frontend Engineer

Skills
React, TypeScript

Experience
Frontend Engineer - SoftCo (2020 - 2024)
- Built React and TypeScript apps.

Education
Bachelor of Science in Computer Science
University of Paris, 2019
"""


def test_confidence_high_when_all_components_applicable():
    job = JobInput(title="Frontend Engineer", description="React apps",
                   required_skills=["react", "typescript"], experience_level="Mid",
                   education_requirement="Bachelor degree")
    r = analyze_cv_text(FULL_CV, job)
    assert r.confidence_level == "HIGH"
    assert r.not_applicable_components == []
    assert set(r.applicable_components) == {"required_skills", "experience", "education"}


def test_confidence_capped_when_component_not_applicable():
    job = JobInput(title="Frontend Engineer", description="React apps",
                   required_skills=[], experience_level="Mid",
                   education_requirement="Bachelor degree")
    r = analyze_cv_text(FULL_CV, job)
    assert "required_skills" in r.not_applicable_components
    assert r.confidence_level != "HIGH"


def test_confidence_capped_with_multiple_not_applicable():
    job = JobInput(title="Frontend Engineer", description="", required_skills=[],
                   experience_level="", education_requirement="Bachelor degree")
    r = analyze_cv_text(FULL_CV, job)
    assert set(r.not_applicable_components) == {"required_skills", "experience"}
    assert r.applicable_components == ["education"]
    assert r.confidence_level != "HIGH"


def test_confidence_low_when_applicable_but_no_evidence():
    weak_cv = """Jane Doe
Cook

Experience
Cook - Bistro (2019 - 2024)
- Prepared meals daily.
"""
    job = JobInput(title="Frontend Engineer", description="React apps",
                   required_skills=["kubernetes"], experience_level="Senior",
                   education_requirement="PhD")
    r = analyze_cv_text(weak_cv, job)
    assert r.confidence_level == "LOW"
    assert r.not_applicable_components == []
