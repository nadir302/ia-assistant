"""Master Prompt V3 pass tests: calibration, confidence, unified statuses,
structured candidate information, evidence pages, protected-attribute notice.

Written during the implementation-only phase; executed in the following
authorized testing phase. No real CVs are used.
"""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

CV_EN = """Jane Doe
Frontend Engineer

Skills
React, TypeScript

Experience
Frontend Engineer - NovaTech (2020 - Present)
- Built React apps with TypeScript.
- Increased page speed by 40% for 12000 users.

Education
Bachelor of Science in Computer Science
University of Paris, 2019

Languages
English, French

Certifications
AWS Certified Cloud Practitioner

Projects
NovaShop storefront
Built a React and TypeScript storefront.
"""

JOB = JobInput(
    title="Frontend Engineer",
    description="Build React apps",
    required_skills=["react", "typescript"],
    experience_level="Mid",
    education_requirement="Bachelor degree",
)


def test_default_weights_reproduce_historical_scoring():
    base = analyze_cv_text(CV_EN, JOB)
    explicit = analyze_cv_text(CV_EN, JobInput(
        title="Frontend Engineer", description="Build React apps",
        required_skills=["react", "typescript"], experience_level="Mid",
        education_requirement="Bachelor degree",
        scoring_weights={"required_skills": 0.6, "experience": 0.25, "education": 0.15},
    ))
    assert explicit.match_score == base.match_score
    assert explicit.score_breakdown == base.score_breakdown
    assert base.scoring_version == "2.0"
    assert base.scoring_config["weights"] == {"required_skills": 0.6, "experience": 0.25, "education": 0.15}
    assert base.scoring_config["source"] == "default"


def test_valid_weights_override_changes_score_deterministically():
    skills_only = analyze_cv_text(CV_EN, JobInput(
        title="Frontend Engineer", description="Build React apps",
        required_skills=["react", "typescript"], experience_level="Mid",
        education_requirement="Bachelor degree",
        scoring_weights={"required_skills": 1.0, "experience": 0.0, "education": 0.0},
    ))
    assert skills_only.scoring_config["source"] == "job"
    # With experience/education weighted 0 the score is the skills component
    # plus the (zero here) preferred bonus.
    assert skills_only.match_score == skills_only.score_breakdown.required_skills


def test_invalid_weights_fall_back_to_historical():
    base = analyze_cv_text(CV_EN, JOB)
    invalid = analyze_cv_text(CV_EN, JobInput(
        title="Frontend Engineer", description="Build React apps",
        required_skills=["react", "typescript"], experience_level="Mid",
        education_requirement="Bachelor degree",
        scoring_weights={"required_skills": 0.9, "experience": 0.9, "education": 0.9},
    ))
    assert invalid.match_score == base.match_score
    assert invalid.scoring_config["weights"] == {"required_skills": 0.6, "experience": 0.25, "education": 0.15}


def test_zero_weight_component_coverage_stays_defined():
    result = analyze_cv_text(CV_EN, JobInput(
        title="Frontend Engineer", description="Build React apps",
        required_skills=["react", "kubernetes"], experience_level="", education_requirement="",
        scoring_weights={"required_skills": 0.0, "experience": 1.0, "education": 0.0},
    ))
    # Only the skills component is applicable and it carries zero weight:
    # coverage falls back to the unweighted mean instead of dividing by 0.
    assert result.evidence_coverage is not None
    assert abs(result.evidence_coverage - 0.5) < 1e-9


def test_mandatory_skills_first_in_interview_structure():
    job = JobInput(
        title="Frontend Engineer", description="Build React apps",
        required_skills=["react", "kubernetes", "docker"],
        preferred_skills=[], experience_level="", education_requirement="",
        mandatory_skills=["kubernetes"],
    )
    result = analyze_cv_text(CV_EN, job)
    assert result.scoring_config["mandatory_skills"] == ["kubernetes"]
    assert result.interview_structure[0].requirement == "kubernetes"
    assert result.interview_structure[0].mandatory is True
    req = {e.requirement: e for e in result.requirements_report}
    assert req["kubernetes"].mandatory is True
    assert req["react"].mandatory is False


def test_unified_statuses_match_partial_no_evidence():
    job = JobInput(
        title="Frontend Engineer", description="Build React apps",
        required_skills=["react", "react native", "kubernetes"],
        experience_level="", education_requirement="",
    )
    result = analyze_cv_text(CV_EN, job)
    by_req = {e.requirement: e for e in result.requirements_report}
    assert by_req["react"].unified_status == "MATCH"
    # React is a same-group sibling of React Native: related, not equivalent.
    assert by_req["react native"].unified_status == "PARTIAL_MATCH"
    assert by_req["react native"].status == "partial"
    assert by_req["kubernetes"].unified_status == "NO_EVIDENCE"


def test_unified_status_not_applicable_for_unspecified_components():
    job = JobInput(
        title="Frontend Engineer", description="Build React apps",
        required_skills=["react"], experience_level="", education_requirement="",
    )
    result = analyze_cv_text(CV_EN, job)
    by_cat = {e.category: e for e in result.requirements_report}
    assert by_cat["experience"].unified_status == "NOT_APPLICABLE"
    assert by_cat["education"].unified_status == "NOT_APPLICABLE"
    # Not applicable must never become a gap or an interview question.
    assert not any("unspecified" in g for g in result.gaps)
    assert len(result.interview_structure) == 0


def test_unified_status_not_verifiable_for_planned_education():
    cv = CV_EN.replace("Bachelor of Science in Computer Science", "Bachelor of Science in Computer Science (planned for 2027)")
    result = analyze_cv_text(cv, JOB)
    edu = next(e for e in result.requirements_report if e.category == "education")
    assert edu.unified_status == "NOT_VERIFIABLE"


def test_evidence_and_verification_coverage_are_distinct():
    result = analyze_cv_text(CV_EN, JobInput(
        title="Frontend Engineer", description="Build React apps",
        required_skills=["react", "kubernetes"], experience_level="Mid",
        education_requirement="Bachelor degree",
    ))
    # Verification: skills+experience+education components are all measured
    # (specified and scored) even though kubernetes evidence is missing.
    assert result.verification_coverage == 1.0
    # Evidence: only 1 of 2 required skills is evidenced.
    assert result.evidence_coverage is not None
    assert result.evidence_coverage < 0.8
    assert result.confidence_level in ("MEDIUM", "HIGH")


def test_confidence_high_for_complete_evidence_and_low_for_empty():
    strong = analyze_cv_text(CV_EN, JOB)
    assert strong.confidence_level == "HIGH"
    assert strong.evidence_coverage == 1.0

    weak_cv = """Jane Doe
Some role description with enough text to be analyzable here today.
Experience
Cook - Bistro (2019 - 2021)
- Prepared meals for guests every day of the week.
"""
    weak = analyze_cv_text(weak_cv, JOB)
    assert weak.evidence_coverage == 0.0
    assert weak.confidence_level == "LOW"


def test_structured_candidate_information_extraction():
    result = analyze_cv_text(CV_EN, JOB)
    assert len(result.experience_roles) >= 1
    role = result.experience_roles[0]
    assert role.title == "Frontend Engineer"
    assert role.company == "NovaTech"
    assert role.start_year == 2020
    assert role.currently_employed is True
    assert {s.lower() for s in role.skills_used} >= {"react", "typescript"}
    assert any("40%" in a.text for a in result.achievements)
    assert {l.name for l in result.languages} == {"English", "French"}
    assert any("AWS" in c.name for c in result.certifications)
    assert len(result.projects) >= 1
    assert "NovaShop" in result.projects[0].name


def test_protected_attributes_stripped_never_scored():
    cv = "Age: 34 years old\nNationality: French\nPhoto available on request\n" + CV_EN
    with_attrs = analyze_cv_text(cv, JOB)
    without_attrs = analyze_cv_text(CV_EN, JOB)
    # Approved replacement (2026-12-15): fragments are stripped before
    # analysis; exactly one fixed neutral message, no kinds, no field.
    assert "protected_attributes_detected" not in with_attrs.model_dump()
    hits = [lim for lim in with_attrs.limitations if lim == "informations personnelles non professionnelles ignorées"]
    assert len(hits) == 1
    assert not any("not used in scoring" in lim for lim in with_attrs.limitations)
    assert with_attrs.match_score == without_attrs.match_score
    assert with_attrs.score_breakdown == without_attrs.score_breakdown


def test_evidence_page_attribution():
    page1 = "Jane Doe\nFrontend Engineer\n\nSkills\nTypeScript\n"
    page2 = "\nExperience\nFrontend Engineer - NovaTech (2020 - Present)\n- Built React apps with TypeScript in this role.\n\nEducation\nBachelor of Science in Computer Science\nUniversity of Paris, 2019\n"
    cv = page1 + page2
    result = analyze_cv_text(cv, JOB, num_pages=2, page_starts=[0, len(page1)])
    react_evidence = [e for e in result.evidence if e.skill == "react"]
    assert react_evidence and react_evidence[0].page == 2
    react_req = next(e for e in result.requirements_report if e.requirement == "react")
    assert react_req.page == 2
