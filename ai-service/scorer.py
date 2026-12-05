from typing import List, Optional

from config import WEIGHTS, PREFERRED_BONUS_MAX, PREFERRED_BONUS_PER_MATCH, ANALYSIS_VERSION
from analyzer.schemas import (
    AnalysisResult, EducationAnalysis, EvidenceItem, ExperienceAnalysis,
    JobInput, PartialMatch, ScoreBreakdown, SkillMatch, UnverifiedRequirement,
)
from analyzer.normalizer import normalize_skill_name, find_related_same_group
from analyzer.matcher import (
    scan_injection, find_skill_evidence, detect_years_of_experience,
    infer_required_years, extract_education_evidence,
)


def _clamp(n: int, lo: int = 0, hi: int = 100) -> int:
    return max(lo, min(hi, n))


def analyze_cv_text(cv_text: str, job: JobInput) -> AnalysisResult:
    original_text = cv_text
    injection = scan_injection(cv_text)
    text = injection.sanitized_text

    evidence_items: List[EvidenceItem] = []
    matching_skills: List[SkillMatch] = []
    partial_matches: List[PartialMatch] = []
    unverified_requirements: List[UnverifiedRequirement] = []
    strengths: List[str] = []
    limitations: List[str] = []

    # --- Required skills ---
    req_skills = [normalize_skill_name(s) for s in (job.required_skills or []) if s and s.strip()]
    # dedupe preserving order
    seen = set()
    req_skills_norm = []
    for s in req_skills:
        if s not in seen:
            seen.add(s); req_skills_norm.append(s)

    matched_req = 0
    for skill in req_skills_norm:
        ev = find_skill_evidence(text, skill)
        if ev:
            matched_req += 1
            matching_skills.append(SkillMatch(skill=skill, evidence=ev, confidence="high"))
            evidence_items.append(EvidenceItem(text=ev, section="skills"))
        else:
            # look for related-but-different
            related_found = None
            related_ev = None
            # check all canonical skills from taxonomy that appear in text and are related
            # we do a small scan: try common related members by checking group neighbors
            from analyzer.normalizer import load_taxonomy
            tax = load_taxonomy()
            group = tax.canonical_to_group.get(skill)
            if group:
                for member in sorted(tax.groups.get(group, set())):
                    if member == skill:
                        continue
                    ev2 = find_skill_evidence(text, member)
                    if ev2:
                        related_found = member
                        related_ev = ev2
                        break
            if related_found and related_ev:
                partial_matches.append(PartialMatch(
                    requirement=skill,
                    found=related_found,
                    explanation=(
                        f"The CV shows evidence of '{related_found}', which is related to '{skill}' but not equivalent. "
                        f"This is treated as a partial match and not counted as meeting the '{skill}' requirement."
                    ),
                ))
                evidence_items.append(EvidenceItem(text=related_ev, section="skills"))
            else:
                unverified_requirements.append(UnverifiedRequirement(
                    requirement=skill,
                    reason=f"No clear evidence of '{skill}' was found in the CV text (unverified, not confirmed absent).",
                ))

    if req_skills_norm:
        required_skills_score = round((matched_req / len(req_skills_norm)) * 100)
    else:
        required_skills_score = 100  # no required skills specified

    # --- Preferred skills (bonus) ---
    pref_skills = [normalize_skill_name(s) for s in (job.preferred_skills or []) if s and s.strip()]
    seenp = set(); pref_norm = []
    for s in pref_skills:
        if s not in seenp:
            seenp.add(s); pref_norm.append(s)
    pref_matched = 0
    for skill in pref_norm:
        ev = find_skill_evidence(text, skill)
        if ev:
            pref_matched += 1
            # add as matching skill if not already present
            if not any(m.skill == skill for m in matching_skills):
                matching_skills.append(SkillMatch(skill=skill, evidence=ev, confidence="medium"))
                evidence_items.append(EvidenceItem(text=ev, section="skills"))
    preferred_bonus = min(PREFERRED_BONUS_MAX, pref_matched * PREFERRED_BONUS_PER_MATCH)

    # --- Experience ---
    years, years_ev, role_notes = detect_years_of_experience(text, job)
    required_years = infer_required_years(job.experience_level)
    experience_analysis: List[ExperienceAnalysis] = []

    # Report unrelated roles explicitly
    unrelated_notes = [n for n in role_notes if n.get("status") == "not_related"]
    relevant_notes = [n for n in role_notes if n.get("status") == "relevant"]

    if unrelated_notes:
        # include as evidence/notes (not counted)
        for n in unrelated_notes[:2]:
            if n.get("evidence"):
                evidence_items.append(EvidenceItem(text=n["evidence"], section="experience"))

    experience_score: Optional[int] = None
    if required_years is None and not job.experience_level:
        experience_score = None  # unverified/unspecified component -> null (no points)
        experience_analysis.append(ExperienceAnalysis(
            required_level="not specified",
            detected_years=years,
            status="unverified",
            evidence=years_ev or "",
            note="No experience level was specified in the job; experience component unverified (no points).",
        ))
    elif years is None:
        # No relevant experience evidenced
        experience_score = None  # unverified component -> null
        if unrelated_notes:
            note = "Experience date ranges were found, but the roles appear not related to this job. No relevant experience was evidenced; marked as unverified (no points)."
        else:
            note = "Could not reliably detect relevant years of experience from the CV text. Marked as unverified (no points)."
        experience_analysis.append(ExperienceAnalysis(
            required_level=job.experience_level or "not specified",
            detected_years=None,
            status="unverified",
            evidence=years_ev or "",
            note=note,
        ))
        unverified_requirements.append(UnverifiedRequirement(
            requirement=f"Experience level: {job.experience_level or 'unspecified'}",
            reason="Relevant experience could not be verified from the CV text.",
        ))
        for n in unrelated_notes[:2]:
            experience_analysis.append(ExperienceAnalysis(
                required_level=job.experience_level or "not specified",
                detected_years=None,
                status="unverified",
                evidence=n.get("evidence", ""),
                note="Not related to this role: " + n.get("reason", "Role not counted as relevant experience."),
            ))
    else:
        if years_ev:
            evidence_items.append(EvidenceItem(text=years_ev, section="experience"))
        if required_years is None:
            experience_score = 70 if years > 0 else 30
            experience_analysis.append(ExperienceAnalysis(
                required_level=job.experience_level,
                detected_years=years,
                status="partial",
                evidence=years_ev or "",
                note=f"Detected approximately {years:g} years of relevant experience; the required level '{job.experience_level}' could not be mapped to a numeric threshold, so comparison is partial.",
            ))
        else:
            if years >= required_years:
                experience_score = 100
                status = "matched"
                note = f"Detected approximately {years:g} years of relevant experience, which meets the '{job.experience_level}' expectation (~{required_years:g}+ years)."
            elif years >= max(0, required_years - 2):
                ratio = years / required_years if required_years > 0 else 1
                experience_score = _clamp(round(ratio * 100))
                status = "partial"
                note = f"Detected approximately {years:g} years of relevant experience; the '{job.experience_level}' expectation is ~{required_years:g}+ years. Evidence is partially aligned."
            else:
                ratio = years / required_years if required_years > 0 else 0
                experience_score = _clamp(round(ratio * 100))
                status = "partial" if years > 0 else "unverified"
                note = f"Detected approximately {years:g} years of relevant experience; the '{job.experience_level}' expectation is ~{required_years:g}+ years. Evidence is limited relative to the stated level."
            experience_analysis.append(ExperienceAnalysis(
                required_level=job.experience_level,
                detected_years=years,
                status=status,
                evidence=years_ev or "",
                note=note,
            ))
        for n in unrelated_notes[:2]:
            experience_analysis.append(ExperienceAnalysis(
                required_level=job.experience_level or "not specified",
                detected_years=None,
                status="unverified",
                evidence=n.get("evidence", ""),
                note="Not related to this role: " + n.get("reason", "Role not counted as relevant experience."),
            ))

    # --- Education ---
    education_analysis: List[EducationAnalysis] = []
    edu_req = (job.education_requirement or "").strip()
    education_score: Optional[int] = None
    if not edu_req:
        education_score = None  # unspecified -> unverified component (null), no points
        education_analysis.append(EducationAnalysis(
            requirement="not specified",
            status="unverified",
            evidence="",
            note="No education requirement was specified; education component unverified (no points).",
        ))
    else:
        status, ev = extract_education_evidence(text, edu_req)
        if ev:
            evidence_items.append(EvidenceItem(text=ev, section="education"))
        # detect "in progress" / "en cours" near education evidence
        in_progress = False
        if ev:
            # look around the evidence in text for in-progress markers
            ev_idx = text.lower().find(ev.lower())
            window = ""
            if ev_idx != -1:
                start = max(0, ev_idx - 60)
                end = min(len(text), ev_idx + len(ev) + 120)
                window = text[start:end].lower()
            in_progress = any(m in window for m in ["en cours", "in progress", "ongoing", "présent", "present", "current"])

        if status == "matched":
            if in_progress:
                education_score = 25
                note = f"Education evidence aligns with '{edu_req}', but appears to be in progress (partial credit)."
                status = "partial"
            else:
                education_score = 100
                note = f"Education evidence found that aligns with '{edu_req}'."
        elif status == "partial":
            education_score = 25 if in_progress else 50
            note = f"Some education evidence was found, but it could not be fully verified against '{edu_req}'." + (" Training appears in progress." if in_progress else "")
        else:
            education_score = None  # unverified -> null
            note = f"No clear education evidence matching '{edu_req}' was found (unverified, not confirmed absent)."
            unverified_requirements.append(UnverifiedRequirement(
                requirement=f"Education: {edu_req}",
                reason="No clear matching education evidence was found in the CV text.",
            ))
        education_analysis.append(EducationAnalysis(
            requirement=edu_req, status=status, evidence=ev or "", note=note,
        ))

    # --- Weighted score ---
    # Unverified components are null and contribute no points (as documented).
    def _score_val(v: Optional[int]) -> int:
        return _clamp(v) if v is not None else 0

    breakdown = ScoreBreakdown(
        required_skills=_clamp(required_skills_score) if required_skills_score is not None else None,
        experience=_clamp(experience_score) if experience_score is not None else None,
        education=_clamp(education_score) if education_score is not None else None,
    )
    raw_score = (
        _score_val(breakdown.required_skills) * WEIGHTS["required_skills"]
        + _score_val(breakdown.experience) * WEIGHTS["experience"]
        + _score_val(breakdown.education) * WEIGHTS["education"]
    )
    final_score = _clamp(round(raw_score + preferred_bonus), 0, 100)

    # --- Strengths / limitations / summary (neutral, evidence-based) ---
    if matching_skills:
        names = ", ".join(m.skill for m in matching_skills[:6])
        strengths.append(f"Evidence found for: {names}.")
    if pref_matched > 0:
        strengths.append(f"{pref_matched} preferred skill(s) also evidenced.")
    if any(e.status == "matched" for e in experience_analysis):
        strengths.append("Experience evidence aligns with the stated level.")
    if any(e.status == "matched" for e in education_analysis):
        strengths.append("Education evidence aligns with the stated requirement.")

    if unverified_requirements:
        limitations.append(
            f"{len(unverified_requirements)} requirement(s) could not be verified from the CV text; these are marked unverified, not confirmed absent."
        )
    if partial_matches:
        limitations.append(
            f"{len(partial_matches)} requirement(s) have related-but-not-equivalent evidence and were treated as partial matches."
        )
    if injection.had_injection:
        limitations.append(
            "Instruction-like content was detected in the CV text and ignored for scoring (prompt-injection safety)."
        )
    if not strengths:
        strengths.append("Limited matching evidence was found in the extracted CV text.")

    # Summary
    summary_parts = [
        f"Decision support (not a hiring decision): based on extracted CV evidence, the match score is {final_score}/100 (v{ANALYSIS_VERSION}).",
        f"Required skills matched: {matched_req}/{len(req_skills_norm) if req_skills_norm else 0}.",
    ]
    if pref_norm:
        summary_parts.append(f"Preferred skills matched: {pref_matched}/{len(pref_norm)}.")
    if unverified_requirements:
        summary_parts.append(f"{len(unverified_requirements)} item(s) unverified.")
    if injection.had_injection:
        summary_parts.append("Instruction-like CV content was ignored.")
    qualification_summary = " ".join(summary_parts)

    # Deduplicate evidence items by text and ensure every evidence is a real substring of original CV text
    seen_ev = set()
    dedup_ev = []
    for e in evidence_items:
        key = e.text.strip()
        if key and key not in seen_ev and key in original_text:
            seen_ev.add(key)
            dedup_ev.append(e)

    # Also ensure evidence inside matching/partial/education/experience are substrings of original (safety)
    matching_skills = [m for m in matching_skills if (not m.evidence) or (m.evidence in original_text)]
    partial_matches = [p for p in partial_matches if True]  # explanation text is ours, not CV evidence
    education_analysis = [EducationAnalysis(**{**e.model_dump(), 'evidence': e.evidence if e.evidence in original_text else ''}) for e in education_analysis]
    experience_analysis = [ExperienceAnalysis(**{**e.model_dump(), 'evidence': e.evidence if e.evidence in original_text else ''}) for e in experience_analysis]

    return AnalysisResult(
        match_score=final_score,
        qualification_summary=qualification_summary,
        matching_skills=matching_skills,
        partial_matches=partial_matches,
        unverified_requirements=unverified_requirements,
        education_analysis=education_analysis,
        experience_analysis=experience_analysis,
        strengths=strengths,
        limitations=limitations,
        score_breakdown=breakdown,
        evidence=dedup_ev,
        analysis_version=ANALYSIS_VERSION,
    )
