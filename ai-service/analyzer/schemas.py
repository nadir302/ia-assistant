from typing import List, Optional, Literal
from pydantic import BaseModel, Field


class JobInput(BaseModel):
    title: str = ""
    description: str = ""
    required_skills: List[str] = Field(default_factory=list)
    preferred_skills: List[str] = Field(default_factory=list)
    experience_level: str = ""
    education_requirement: str = ""


class EvidenceItem(BaseModel):
    text: str
    section: str


class SkillMatch(BaseModel):
    skill: str
    evidence: str
    confidence: Literal["high", "medium", "low"]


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


class ScoreBreakdown(BaseModel):
    required_skills: Optional[int] = Field(default=None, ge=0, le=100)
    experience: Optional[int] = Field(default=None, ge=0, le=100)
    education: Optional[int] = Field(default=None, ge=0, le=100)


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
