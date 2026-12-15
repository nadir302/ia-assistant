from typing import Dict, List, Optional, Literal
from pydantic import BaseModel, Field


class JobInput(BaseModel):
    title: str = ""
    description: str = ""
    required_skills: List[str] = Field(default_factory=list)
    preferred_skills: List[str] = Field(default_factory=list)
    experience_level: str = ""
    education_requirement: str = ""
    # Full pass (additive): recruiter calibration. Weights must sum to 1.0;
    # mandatory_skills is a subset of required_skills (flagging only, the
    # existing formula is unchanged unless a valid weights override is given).
    scoring_weights: Optional[Dict[str, float]] = None
    mandatory_skills: List[str] = Field(default_factory=list)
    calibration_template: Optional[str] = None
    # Full pass 2 (additive): structured recruiter criteria beyond skills.
    # Display/matching rows only — they never enter the scoring formula.
    certifications: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    responsibilities: List[str] = Field(default_factory=list)


class EvidenceItem(BaseModel):
    text: str
    section: str
    # H1.4 additive traceability: which skill this evidence concerns and its nature.
    skill: Optional[str] = None
    kind: Optional[Literal["declared", "project", "experience"]] = None
    # Full pass: 1-based document page of the evidence when known.
    page: Optional[int] = None


class SkillMatch(BaseModel):
    skill: str
    evidence: str
    confidence: Literal["high", "medium", "low"]
    # H1.4 additive: nature of the evidence and CV section it was found in.
    kind: Optional[Literal["declared", "project", "experience"]] = None
    section: Optional[str] = None
    # Full pass 2: display category + domains backed by actual use.
    evidence_category: Optional[Literal["DECLARED", "PROJECT_DEMONSTRATED", "EXPERIENCE_DEMONSTRATED", "NOT_VERIFIABLE"]] = None
    contexts: List[str] = Field(default_factory=list)
    matching_method: Optional[Literal["exact", "alias", "window"]] = None


class PartialMatch(BaseModel):
    requirement: str
    found: str
    explanation: str


class UnverifiedRequirement(BaseModel):
    requirement: str
    reason: str


class EducationAnalysis(BaseModel):
    requirement: str
    status: Literal["matched", "partial", "unverified"]
    evidence: str
    note: str


class ExperienceAnalysis(BaseModel):
    required_level: str
    detected_years: Optional[float] = None
    status: Literal["matched", "partial", "unverified"]
    evidence: str
    note: str


class DocumentQuality(BaseModel):
    """Measurable quality signals for the extracted CV text (H1.2, additive)."""

    status: Literal["OK", "LIMITED", "UNRELIABLE"]
    reasons: List[Literal[
        "TEXT_TOO_SHORT",
        "HIGH_REPLACEMENT_RATIO",
        "HIGH_DUPLICATION",
        "SHORT_TEXT",
        "REPLACEMENT_CHARS_PRESENT",
        "MODERATE_DUPLICATION",
        "LOW_CHARS_PER_PAGE",
        "FRAGMENTED_TEXT",
    ]] = Field(default_factory=list)
    total_chars: int = Field(ge=0)
    word_count: int = Field(ge=0)
    pages: Optional[int] = Field(default=None, ge=1)
    chars_per_page: Optional[float] = Field(default=None, ge=0)
    replacement_ratio: float = Field(ge=0, le=1)
    duplication_ratio: float = Field(ge=0, le=1)
    avg_line_chars: float = Field(ge=0)


class RequirementReport(BaseModel):
    """Per-requirement verdict (full-implementation pass, additive)."""

    requirement: str
    category: Literal["skill", "experience", "education", "certification", "language"]
    status: Literal["matched", "partial", "unverified"]
    evidence: str = ""
    confidence: Optional[Literal["high", "medium", "low"]] = None
    kind: Optional[Literal["declared", "project", "experience"]] = None
    section: Optional[str] = None
    found: Optional[str] = None
    explanation: str = ""
    # Unified status model (single vocabulary, see docs/HIREFLOW_BASELINE.md)
    unified_status: Literal["MATCH", "PARTIAL_MATCH", "NO_EVIDENCE", "NOT_VERIFIABLE", "NOT_APPLICABLE", "CONFLICTING_EVIDENCE"] = "NOT_VERIFIABLE"
    mandatory: bool = False
    page: Optional[int] = None
    evidence_category: Optional[Literal["DECLARED", "PROJECT_DEMONSTRATED", "EXPERIENCE_DEMONSTRATED", "NOT_VERIFIABLE", "NEGATED", "CONFLICTING"]] = None
    matching_method: Optional[Literal["exact", "alias", "window"]] = None


class RoleExperience(BaseModel):
    title: str = ""
    company: str = ""
    start_year: Optional[int] = None
    end_year: Optional[int] = None
    currently_employed: bool = False
    duration_years: Optional[float] = None
    relevance: Literal["relevant", "partially_relevant", "not_related", "insufficient_info"] = "insufficient_info"
    skills_used: List[str] = Field(default_factory=list)
    evidence: str = ""
    responsibilities: List[str] = Field(default_factory=list)
    employment_type: Literal["employment", "internship", "freelance", "volunteering", "unknown"] = "unknown"
    management_evidence: List[str] = Field(default_factory=list)


class DomainProfile(BaseModel):
    domain: str
    domain_key: str = ""
    strength: Literal["strong", "moderate", "weak", "insufficient"] = "insufficient"
    evidence: List[str] = Field(default_factory=list)
    sources: List[str] = Field(default_factory=list)


class ProgressionItem(BaseModel):
    title: str = ""
    start_year: Optional[int] = None
    seniority_hint: str = ""


class ResponsibilityMatch(BaseModel):
    requirement: str
    evidence: str = ""
    match_type: Literal["related"] = "related"


class DraftSkill(BaseModel):
    skill: str
    evidence: str = ""


class NamedEvidence(BaseModel):
    name: str
    evidence: str = ""


class JobDescriptionAnalysis(BaseModel):
    detected_title: str = ""
    seniority: str = ""
    domain: str = ""
    required_skills: List[DraftSkill] = Field(default_factory=list)
    preferred_skills: List[DraftSkill] = Field(default_factory=list)
    certifications: List[NamedEvidence] = Field(default_factory=list)
    languages: List[NamedEvidence] = Field(default_factory=list)
    min_experience_years: Optional[int] = None
    education_requirement: str = ""
    responsibilities: List[str] = Field(default_factory=list)


class AchievementItem(BaseModel):
    text: str
    section: str = ""


class CandidateInfoItem(BaseModel):
    name: str
    evidence: str = ""
    section: str = ""


class ProjectItem(BaseModel):
    name: str
    skills_used: List[str] = Field(default_factory=list)
    evidence: str = ""
    section: str = ""


class InterviewFocus(BaseModel):
    requirement: str
    category: Literal["skill", "experience", "education"]
    status: Literal["matched", "partial", "unverified"]
    question: str
    mandatory: bool = False


class ScoreBreakdown(BaseModel):
    required_skills: Optional[int] = Field(default=None, ge=0, le=100)
    experience: Optional[int] = Field(default=None, ge=0, le=100)
    education: Optional[int] = Field(default=None, ge=0, le=100)
    # Additive in H2.2 (decision D4: keep + make visible). Points added to the
    # weighted score for matched preferred skills (cap PREFERRED_BONUS_MAX=5).
    preferred_bonus: int = Field(default=0, ge=0, le=100)


class AnalysisResult(BaseModel):
    match_score: int = Field(ge=0, le=100)
    qualification_summary: str
    matching_skills: List[SkillMatch] = Field(default_factory=list)
    partial_matches: List[PartialMatch] = Field(default_factory=list)
    unverified_requirements: List[UnverifiedRequirement] = Field(default_factory=list)
    education_analysis: List[EducationAnalysis] = Field(default_factory=list)
    experience_analysis: List[ExperienceAnalysis] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    score_breakdown: ScoreBreakdown
    evidence: List[EvidenceItem] = Field(default_factory=list)
    analysis_version: str
    # Additive in H1.2; always populated by scorer.analyze_cv_text.
    document_quality: Optional[DocumentQuality] = None
    # Additive in H2.1a (reporting only, no score change): fraction of the
    # applicable component weight that was actually measured, and per-component
    # coverage status. None when no component is applicable.
    score_coverage: Optional[float] = Field(default=None, ge=0, le=1)
    component_coverage: Optional[Dict[str, Literal["measured", "unverified", "unspecified"]]] = None
    # Full-implementation pass (additive): language detection + per-requirement
    # report + gaps + interview questions. Deterministic, evidence-based only.
    detected_language: str = "unknown"
    requirements_report: List[RequirementReport] = Field(default_factory=list)
    gaps: List[str] = Field(default_factory=list)
    interview_questions: List[str] = Field(default_factory=list)
    # Full pass: global confidence + decomposed coverages + scoring provenance
    confidence_level: Literal["LOW", "MEDIUM", "HIGH"] = "LOW"
    evidence_coverage: Optional[float] = Field(default=None, ge=0, le=1)
    verification_coverage: Optional[float] = Field(default=None, ge=0, le=1)
    scoring_version: str = "2.0"
    scoring_config: Optional[Dict] = None
    # Full pass: structured candidate information (evidence-based only)
    experience_roles: List[RoleExperience] = Field(default_factory=list)
    achievements: List[AchievementItem] = Field(default_factory=list)
    languages: List[CandidateInfoItem] = Field(default_factory=list)
    certifications: List[CandidateInfoItem] = Field(default_factory=list)
    projects: List[ProjectItem] = Field(default_factory=list)
    interview_structure: List[InterviewFocus] = Field(default_factory=list)
    # Full pass 2: domains, contradictions, responsibility relations (display only)
    candidate_domains: List[DomainProfile] = Field(default_factory=list)
    target_domain: Optional[str] = None
    domain_alignment: str = ""
    contradictions: List[str] = Field(default_factory=list)
    responsibility_matches: List[ResponsibilityMatch] = Field(default_factory=list)
    career_progression: List[ProgressionItem] = Field(default_factory=list)
    applicable_components: List[str] = Field(default_factory=list)
    not_applicable_components: List[str] = Field(default_factory=list)
