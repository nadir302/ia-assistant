"""H2.2 tests: preferred bonus visible in breakdown (D4), partial credit stays 0 (D3)."""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

CV = """Jane Doe
Frontend Engineer

Skills
React, TypeScript, Python, Git, Docker

Experience
Frontend Engineer - NovaTech (2020 - Present)
- Built React apps with TypeScript.

Education
Bachelor of Science in Computer Science
University of Paris, 2019
"""

T = "Frontend Engineer"


def test_preferred_bonus_visible_in_breakdown_score_unchanged():
    job = JobInput(title=T, description="Build React apps", required_skills=["react", "typescript"], preferred_skills=["python", "git"], experience_level="Mid", education_requirement="Bachelor degree")
    result = analyze_cv_text(CV, job)
    assert result.score_breakdown.preferred_bonus == 2
    assert result.match_score == 100  # 60 + 25 + 15 weighted, bonus capped by clamp


def test_preferred_bonus_below_cap_adds_points_visibly():
    job = JobInput(title=T, description="Build React apps", required_skills=["kubernetes"], preferred_skills=["react", "typescript"], experience_level="", education_requirement="")
    result = analyze_cv_text(CV, job)
    assert result.score_breakdown.preferred_bonus == 2
    assert result.match_score == 2  # required 0 + bonus 2, formula unchanged


def test_preferred_bonus_capped_at_five():
    job = JobInput(
        title=T, description="Build React apps", required_skills=["kubernetes"],
        preferred_skills=["react", "typescript", "python", "git", "docker", "html", "css"],
        experience_level="", education_requirement="",
    )
    result = analyze_cv_text(CV, job)
    # CV mentions react/typescript/python/git/docker (5) -> capped at 5 anyway;
    # html/css absent, so exactly the cap via matched count here.
    assert result.score_breakdown.preferred_bonus == 5
    assert result.match_score == 5


def test_no_preferred_skills_bonus_zero():
    job = JobInput(title=T, description="Build React apps", required_skills=["react"], experience_level="", education_requirement="")
    result = analyze_cv_text(CV, job)
    assert result.score_breakdown.preferred_bonus == 0


def test_partial_sibling_worth_zero_points_d3():
    cv = CV.replace("React, TypeScript, Python, Git, Docker", "Vue.js").replace(
        "Built React apps with TypeScript.", "Built Vue apps."
    )
    job = JobInput(title=T, description="Build React apps", required_skills=["react"], experience_level="", education_requirement="")
    result = analyze_cv_text(cv, job)
    assert result.match_score == 0
    assert result.score_breakdown.required_skills == 0
    assert any(p.requirement == "react" for p in result.partial_matches)


def test_0_0_with_preferred_bonus_is_bonus_only():
    job = JobInput(title=T, description="Build React apps", required_skills=[], preferred_skills=["react", "typescript", "python"], experience_level="", education_requirement="Bachelor degree")
    result = analyze_cv_text(CV, job)
    assert result.score_breakdown.required_skills is None
    assert result.score_breakdown.preferred_bonus == 3
    assert result.match_score == 18  # 15 (education) + 3 (bonus), D1/D2 unchanged
