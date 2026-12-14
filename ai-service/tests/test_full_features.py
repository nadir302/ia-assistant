"""Full-implementation pass tests: language, report/gaps/questions, dates, relevance, taxonomy."""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.matcher import detect_language, detect_years_of_experience  # noqa: E402
from analyzer.normalizer import normalize_skill_name  # noqa: E402
from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

CV_EN = """Jane Doe
Frontend Engineer

Skills
React, TypeScript

Experience
Frontend Engineer - NovaTech (2020 - Present)
- Built React apps with TypeScript.

Education
Bachelor of Science in Computer Science
University of Paris, 2019
"""

CV_FR = """Jean Dupont
Developpeur Frontend

Competences
React, TypeScript

Experience professionnelle
Developpeur Frontend - NovaTech (2020 - Present)
- Developpement React avec TypeScript.

Formation
Licence en informatique
Universite de Paris, 2019
"""

JOB_EN = JobInput(title="Frontend Engineer", description="Build React apps", required_skills=["react", "kubernetes"], experience_level="Mid", education_requirement="Bachelor degree")


def test_detect_language_en_fr_unknown():
    assert detect_language(CV_EN) == "en"
    assert detect_language(CV_FR) == "fr"
    assert detect_language("") == "unknown"
    assert detect_language("12345 !!!") == "unknown"


def test_requirements_report_and_gaps_en():
    result = analyze_cv_text(CV_EN, JOB_EN)
    by_requirement = {e.requirement: e for e in result.requirements_report}
    assert by_requirement["react"].status == "matched"
    assert by_requirement["react"].evidence in CV_EN
    assert by_requirement["react"].kind in ("declared", "experience", "project")
    assert by_requirement["kubernetes"].status == "unverified"
    cats = {e.category for e in result.requirements_report}
    assert cats == {"skill", "experience", "education"}
    assert any("kubernetes" in g for g in result.gaps)
    assert any("kubernetes" in q for q in result.interview_questions)
    assert len(result.interview_questions) <= 8
    assert result.detected_language == "en"


def test_gaps_and_questions_fr():
    job = JobInput(title="Developpeur Frontend", description="Construire des interfaces", required_skills=["react", "kubernetes"], experience_level="Mid", education_requirement="Licence")
    result = analyze_cv_text(CV_FR, job)
    assert result.detected_language == "fr"
    assert any("kubernetes" in q for q in result.interview_questions)
    assert any("utilisé" in q or "utilise" in q for q in result.interview_questions)


def test_education_gap_wording_no_double_prefix():
    job = JobInput(title="Frontend Engineer", description="Build React apps", required_skills=["react"], experience_level="", education_requirement="PhD")
    result = analyze_cv_text(CV_EN, job)
    assert result.requirements_report[-1].category == "education"
    assert result.requirements_report[-1].status == "partial"
    assert all("Education (Education" not in g for g in result.gaps)
    assert all("Education (Education" not in q for q in result.interview_questions)
    assert any("fam" not in g and "Education requirement 'PhD'" in g for g in result.gaps)


def test_month_date_ranges_detected():
    job = JobInput(title="Frontend Engineer", description="Build React apps", required_skills=["react"], experience_level="Senior", education_requirement="")
    cv = CV_EN.replace("(2020 - Present)", "(Jan 2020 - Dec 2025)")
    years, _ev, _notes = detect_years_of_experience(cv, job)
    assert years is not None and years >= 5
    cv2 = CV_EN.replace("(2020 - Present)", "(01/2020 - 12/2025)")
    years2, _ev2, _notes2 = detect_years_of_experience(cv2, job)
    assert years2 is not None and years2 >= 5


def test_fragmented_word_per_line_years_detected():
    job = JobInput(title="Frontend Engineer", description="Build React apps", required_skills=["react"], experience_level="Mid", education_requirement="")
    fragmented = "\n".join(CV_EN.split())
    years, _ev, _notes = detect_years_of_experience(fragmented, job)
    assert years is not None and years >= 5


def test_fragmented_fallback_not_triggered_by_single_keyword_in_unrelated_section():
    # Culinary section mentioning one required skill once must stay not_related
    # through the fragmented fallback (needs >=2 skill keywords).
    job = JobInput(title="Ingenieur DevOps", description="Maintenir les pipelines de production", required_skills=["docker", "kubernetes"], experience_level="senior", education_requirement="")
    cv = (
        "Jean Dupont\n\nExperience professionnelle\nChef de cuisine - Le Bistro (2018 - Present)\n"
        "- Développement professionnel Docker en production.\n- Gestion des menus de saison.\n"
    )
    years, _ev, notes = detect_years_of_experience(cv, job)
    assert years is None
    assert all(n.get("status") == "not_related" for n in notes)


def test_synonym_relevance_web_developer():
    job = JobInput(title="Frontend Engineer", description="Build interfaces", required_skills=["react"], experience_level="Mid", education_requirement="")
    cv = (
        "Jane Doe\n\nExperience\nWeb Developer - Shop (2020 - Present)\n"
        "- Customer service and sales support.\n\nEducation\nBachelor of Science, University, 2019\n"
    )
    years, _ev, notes = detect_years_of_experience(cv, job)
    assert years is not None and years >= 5
    assert any(n.get("status") == "relevant" for n in notes)


def test_new_taxonomy_canonicals_and_react_boundary():
    assert normalize_skill_name("FastAPI") == "fastapi"
    assert normalize_skill_name("ReactNative") == "react native"
    assert normalize_skill_name("PowerBI") == "power bi"
    job = JobInput(title="Frontend Engineer", description="d", required_skills=["react"], experience_level="", education_requirement="")
    cv = CV_EN.replace("React, TypeScript", "React Native").replace("Built React apps with TypeScript.", "Built React Native apps.")
    result = analyze_cv_text(cv, job)
    # React Native must not credit react (boundary preserved); it may surface
    # as a partial via the same frontend group, which is honest reporting.
    assert "react" not in {m.skill for m in result.matching_skills}
    job_rn = JobInput(title="Mobile Developer", description="d", required_skills=["react native"], experience_level="", education_requirement="")
    result_rn = analyze_cv_text(cv, job_rn)
    assert "react native" in {m.skill for m in result_rn.matching_skills}
