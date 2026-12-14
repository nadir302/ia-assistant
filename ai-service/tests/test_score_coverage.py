"""H2.1a coverage reporting tests: additive fields, score formula unchanged."""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

CV = """Jane Doe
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

T = "Frontend Engineer"


def test_full_coverage_when_all_components_measured():
    job = JobInput(title=T, description="Build React apps", required_skills=["react", "typescript"], experience_level="Mid", education_requirement="Bachelor degree")
    result = analyze_cv_text(CV, job)
    assert result.match_score == 100
    assert result.score_coverage == 1.0
    assert result.component_coverage == {
        "required_skills": "measured",
        "experience": "measured",
        "education": "measured",
    }


def test_partial_coverage_when_experience_unverified():
    cv = CV.replace(
        "Frontend Engineer - NovaTech (2020 - Present)\n- Built React apps with TypeScript.",
        "Chef - Bistro (2019 - Present)\n- Seasonal menus.",
    )
    job = JobInput(title=T, description="Build React apps", required_skills=["react", "typescript"], experience_level="Senior", education_requirement="Bachelor degree")
    result = analyze_cv_text(cv, job)
    assert result.match_score == 75  # unchanged formula: experience null contributes 0
    assert result.component_coverage["experience"] == "unverified"
    assert result.score_coverage == 0.75  # (0.60 + 0.15) / 1.00


def test_unspecified_components_excluded_from_coverage_denominator():
    job = JobInput(title=T, description="Build React apps", required_skills=["react", "typescript"], experience_level="", education_requirement="")
    result = analyze_cv_text(CV, job)
    assert result.component_coverage == {
        "required_skills": "measured",
        "experience": "unspecified",
        "education": "unspecified",
    }
    assert result.score_coverage == 1.0


def test_no_applicable_components_coverage_is_none_score_unchanged():
    job = JobInput(title=T, description="Build React apps", required_skills=[], experience_level="", education_requirement="")
    result = analyze_cv_text(CV, job)
    assert result.score_coverage is None
    assert result.component_coverage == {
        "required_skills": "unspecified",
        "experience": "unspecified",
        "education": "unspecified",
    }
    # H2.1a does NOT change the 0/0 semantics (decision D1 pending): still 60.
    assert result.match_score == 60
    assert result.score_breakdown.required_skills == 100


def test_zero_match_is_measured_not_unverified():
    job = JobInput(title=T, description="Build React apps", required_skills=["kubernetes"], experience_level="", education_requirement="Bachelor degree")
    result = analyze_cv_text(CV, job)
    assert result.match_score == 15  # education only, formula unchanged
    assert result.component_coverage == {
        "required_skills": "measured",
        "experience": "unspecified",
        "education": "measured",
    }
    assert result.score_coverage == 1.0


def test_education_specified_but_unverified_reduces_coverage():
    # No education keywords anywhere (note: "Engineer" titles match the
    # bachelor keyword list in the matcher, so this CV avoids the word).
    cv_no_education = (
        "Jane Doe\nDeveloper\n\nSkills\nReact\n\n"
        "Experience\nDeveloper - NovaTech (2020 - Present)\n- Built React apps.\n"
    )
    job = JobInput(title=T, description="Build React apps", required_skills=["react"], experience_level="", education_requirement="Bachelor degree")
    result = analyze_cv_text(cv_no_education, job)
    assert result.component_coverage["education"] == "unverified"
    assert result.score_coverage == 0.8  # 0.60 / (0.60 + 0.15)


def test_scores_locked_against_pre_h2_probes():
    # Every score below was measured before H2.1a (H2 analysis probes).
    cases = [
        (JobInput(title=T, description="Build React apps", required_skills=[], experience_level="", education_requirement=""), 60),
        (JobInput(title=T, description="Build React apps", required_skills=[], experience_level="", education_requirement="Bachelor degree"), 75),
        (JobInput(title=T, description="Build React apps", required_skills=["kubernetes"], experience_level="", education_requirement=""), 0),
        (JobInput(title=T, description="Build React apps", required_skills=[], preferred_skills=["react", "typescript", "python"], experience_level="", education_requirement=""), 62),
    ]
    for job, expected in cases:
        assert analyze_cv_text(CV, job).match_score == expected
