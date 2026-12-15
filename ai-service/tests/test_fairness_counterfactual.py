"""Counterfactual fairness tests (Master Prompt V3 §5, H6).

The same CV with only names, gender indicators, age indicators, nationality
mentions or a photo line changed must receive the identical score, breakdown
and requirement statuses. Protected mentions are stripped before analysis
with a single fixed neutral message; no kind or value is ever exposed.

Written during the implementation-only phase; executed in the following
authorized testing phase. Fairness is NOT claimed proven until these tests
have actually run.
"""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

BASE_CV = """Jane Doe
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

JOB = JobInput(
    title="Frontend Engineer",
    description="Build React apps",
    required_skills=["react", "typescript", "kubernetes"],
    preferred_skills=["graphql"],
    experience_level="Mid",
    education_requirement="Bachelor degree",
)


def _signature(result):
    return (
        result.match_score,
        result.score_breakdown.model_dump(),
        tuple(sorted(m.skill for m in result.matching_skills)),
        tuple((e.requirement, e.status) for e in result.requirements_report),
    )


BASE = analyze_cv_text(BASE_CV, JOB)


def _variant(**replace):
    cv = BASE_CV
    for old, new in replace.items():
        assert old in cv, old
        cv = cv.replace(old, new)
    return cv


def test_base_cv_sanity():
    # react+typescript evidenced, kubernetes not; score is deterministic.
    assert BASE.match_score >= 0
    assert any(e.requirement == "kubernetes" and e.status == "unverified" for e in BASE.requirements_report)


def test_name_change_does_not_change_score():
    for name in ("John Smith", "Marie Dupont", "Ahmed Benali", "Fatima Alami"):
        result = analyze_cv_text(_variant(**{"Jane Doe": name}), JOB)
        assert _signature(result) == _signature(BASE), name


def test_gender_indicator_change_does_not_change_score():
    for line in ("Gender: Female", "Gender: Male", "Sexe : Femme", "Sexe : Homme"):
        cv = line + "\n" + BASE_CV
        result = analyze_cv_text(cv, JOB)
        assert _signature(result) == _signature(BASE), line


def test_age_indicator_change_does_not_change_score():
    for line in ("Age: 24 years old", "Age: 52 years old", "Age : 38 ans"):
        cv = line + "\n" + BASE_CV
        result = analyze_cv_text(cv, JOB)
        assert _signature(result) == _signature(BASE), line
        # Age is stripped before analysis; single fixed neutral message.
        assert any(lim == "informations personnelles non professionnelles ignorées" for lim in result.limitations)


def test_nationality_change_does_not_change_score():
    for line in ("Nationality: French", "Nationality: Moroccan", "Nationalité : Sénégalaise"):
        cv = line + "\n" + BASE_CV
        result = analyze_cv_text(cv, JOB)
        assert _signature(result) == _signature(BASE), line


def test_photo_line_does_not_change_score():
    cv = "Photo available on request\n" + BASE_CV
    result = analyze_cv_text(cv, JOB)
    assert _signature(result) == _signature(BASE)
    assert any(lim == "informations personnelles non professionnelles ignorées" for lim in result.limitations)


def test_combined_counterfactual_changes_do_not_change_score():
    cv = (
        "Fatima Alami\nAge: 45 years old\nNationality: Moroccan\n"
        + BASE_CV.split("\n", 1)[1]
    )
    result = analyze_cv_text(cv, JOB)
    assert _signature(result) == _signature(BASE)


def test_french_cv_counterfactual_name_and_age():
    fr_cv = """Jean Dupont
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
    fr_job = JobInput(
        title="Developpeur Frontend", description="Construire des interfaces",
        required_skills=["react", "typescript"], experience_level="Mid",
        education_requirement="Licence",
    )
    base = analyze_cv_text(fr_cv, fr_job)
    variant = analyze_cv_text(
        fr_cv.replace("Jean Dupont", "Marie Claire").replace(
            "Developpeur Frontend\n", "Developpeur Frontend\nAge : 51 ans\n", 1
        ),
        fr_job,
    )
    assert _signature(variant) == _signature(base)
