"""Protected-information stripping: false-positive guards + true-positive removal.

Approved replacement (2026-12-15): personal non-professional mentions are
removed from the text BEFORE analysis, with a single fixed neutral message
in limitations ("informations personnelles non professionnelles ignorées").
No attribute kind or value is ever exposed. These tests must fail if the
stripping damages professional content (experience durations, skills,
employer history, product names, job-description wording).

Written before the implementation: expected to FAIL on the pre-change code.
"""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.matcher import strip_protected_attribute_mentions  # noqa: E402
from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

NEUTRAL = "informations personnelles non professionnelles ignorées"


# --- Unit level: professional phrases must survive untouched -----------------

def test_strip_preserves_years_of_experience_phrases():
    for text in (
        "Software engineer with 5 ans d'expérience en Python",
        "More than 10 years of experience in Python",
        "Plus de 10 ans d'expérience professionnelle",
        "5 years of experience building REST APIs",
    ):
        out, stripped = strip_protected_attribute_mentions(text)
        assert out == text, text
        assert stripped is False


def test_strip_preserves_company_and_product_phrases():
    for text in (
        "Joined a company founded 20 years ago to build Python APIs",
        "Expert in photo editing and Photoshop",
        "Photoshop, Illustrator and Figma",
        "Built a nationality verification module for onboarding",
        "Experience with photo uploads at scale",
    ):
        out, stripped = strip_protected_attribute_mentions(text)
        assert out == text, text
        assert stripped is False


def test_strip_removes_true_protected_mentions():
    cases = [
        ("Age: 34 years old", "Age"),
        ("Âge : 34 ans", "Âge"),
        ("Date de naissance : 12/03/1990", "naissance"),
        ("Date of birth: 1990-03-12", "Date of birth"),
        ("Nationality: French", "Nationality"),
        ("Nationalité : Marocaine", "Nationalité"),
        ("Photo available on request", "Photo"),
    ]
    for text, marker in cases:
        out, stripped = strip_protected_attribute_mentions(text)
        assert stripped is True, text
        assert marker.lower() not in out.lower(), (text, out)


# --- Scorer level: professional analysis must be unharmed --------------------

CV_FR_EXP = """Jane Doe
Developpeuse Python

Competences
Python, SQL

Experience
Developpeuse Python - DataCo (2019 - 2024)
- 5 ans d'expérience en Python chez DataCo.
- Plus de 10 ans d'expérience au total dans le logiciel.

Education
Licence en informatique
Universite de Paris, 2018
"""

JOB_FR = JobInput(
    title="Developpeuse Python", description="Construire des APIs",
    required_skills=["python", "sql"], experience_level="Mid",
    education_requirement="Licence",
)


def test_scorer_experience_phrases_not_stripped():
    result = analyze_cv_text(CV_FR_EXP, JOB_FR)
    assert result.score_breakdown.experience is not None
    assert {"python", "sql"} <= {m.skill for m in result.matching_skills}
    assert not any(NEUTRAL in lim for lim in result.limitations)
    assert "protected_attributes_detected" not in result.model_dump()
    assert not any("not used in scoring" in lim for lim in result.limitations)


CV_WITH_DOB = """Jane Doe
Date de naissance : 12/03/1990
Frontend Engineer

Skills
React, TypeScript

Experience
Frontend Engineer - NovaTech (2019 - 2024)
- Built React apps with TypeScript.

Education
Bachelor of Science in Computer Science
University of Paris, 2019
"""

CV_WITHOUT_DOB = CV_WITH_DOB.replace("Date de naissance : 12/03/1990\n", "")

JOB_EN = JobInput(
    title="Frontend Engineer", description="Build React apps",
    required_skills=["react", "typescript"], experience_level="Mid",
    education_requirement="Bachelor degree",
)


def test_scorer_dob_stripped_experience_dates_untouched():
    with_dob = analyze_cv_text(CV_WITH_DOB, JOB_EN)
    without_dob = analyze_cv_text(CV_WITHOUT_DOB, JOB_EN)
    # Professional content identical: same breakdown (experience dates near a
    # birth date must not be damaged by the stripping).
    assert with_dob.score_breakdown == without_dob.score_breakdown
    assert with_dob.match_score == without_dob.match_score
    assert any(NEUTRAL == lim.strip() for lim in with_dob.limitations)
    assert not any(NEUTRAL in lim for lim in without_dob.limitations)
    dumped = with_dob.model_dump()
    assert "protected_attributes_detected" not in dumped


def test_scorer_header_protected_mentions_single_neutral_message():
    cv = "Age: 34 years old\nNationality: French\nPhoto available on request\n" + CV_WITHOUT_DOB.replace("Jane Doe\n", "Jane Doe\n", 1)
    clean = analyze_cv_text(CV_WITHOUT_DOB, JOB_EN)
    stripped = analyze_cv_text(cv, JOB_EN)
    assert stripped.score_breakdown == clean.score_breakdown
    assert stripped.match_score == clean.match_score
    hits = [lim for lim in stripped.limitations if NEUTRAL in lim]
    assert len(hits) == 1
    # No deducted attribute kind or value may leak anywhere in the result.
    blob = str(stripped.model_dump()).lower()
    assert "protected_attributes_detected" not in blob
    assert "nationality: french" not in blob
    assert "34 years old" not in blob
