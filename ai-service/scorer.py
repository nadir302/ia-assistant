import bisect
import re
from typing import Dict, List, Optional

from config import WEIGHTS, PREFERRED_BONUS_MAX, PREFERRED_BONUS_PER_MATCH, ANALYSIS_VERSION, SCORING_VERSION
from analyzer.schemas import (
    AnalysisResult, AchievementItem, CandidateInfoItem, DomainProfile, EducationAnalysis, EvidenceItem, ExperienceAnalysis,
    InterviewFocus, JobInput, PartialMatch, ProjectItem, ProgressionItem, RequirementReport, ResponsibilityMatch, RoleExperience,
    ScoreBreakdown, SkillMatch, UnverifiedRequirement,
)
from analyzer.normalizer import load_taxonomy, normalize_skill_name, find_related_same_group
from analyzer.quality import assess_document_quality
from analyzer.matcher import (
    scan_injection, find_skill_evidence, skill_is_explicitly_negated,
    detect_years_of_experience, detect_language, strip_protected_attribute_mentions,
    extract_achievements, extract_certifications, extract_languages,
    extract_professional_roles, extract_projects, find_skill_contradiction, skill_matching_method,
    _skills_mentioned_in, _split_sections,
    infer_required_years, extract_education_evidence, detect_education_line_status,
)
from analyzer.domains import candidate_domains, classify_job_domain, domain_alignment_text, domain_label, skill_domain_contexts


def _clamp(n: int, lo: int = 0, hi: int = 100) -> int:
    return max(lo, min(hi, n))


def _evidence_category(kind) -> str:
    """Display-only evidence category derived from the evidence kind.

    Never feeds the score: declared/project/experience occurrences count
    exactly as before (formula unchanged)."""
    return {
        "declared": "DECLARED",
        "project": "PROJECT_DEMONSTRATED",
        "experience": "EXPERIENCE_DEMONSTRATED",
    }.get(kind or "", "NOT_VERIFIABLE")


def analyze_cv_text(cv_text: str, job: JobInput, num_pages: Optional[int] = None, page_starts: Optional[List[int]] = None) -> AnalysisResult:
    original_text = cv_text

    def _page_of(snippet: str) -> Optional[int]:
        if not page_starts or not snippet:
            return None
        idx = original_text.find(snippet)
        if idx < 0:
            return None
        return bisect.bisect_right(page_starts, idx)
    # Document quality is assessed on the raw extracted text, before any
    # sanitization, so extraction defects are visible even if scoring proceeds.
    document_quality = assess_document_quality(original_text, num_pages=num_pages)
    injection = scan_injection(cv_text)
    text = injection.sanitized_text
    # Approved 2026-12-15: strip personal non-professional fragments BEFORE
    # any analysis. Only a single fixed neutral message is reported (below);
    # no attribute kind or value is ever exposed. Note: recruiters still see
    # the original PDF in the product UI — stripping protects the computation
    # only, not the document display.
    text, _stripped_personal = strip_protected_attribute_mentions(text)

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
    contradictions: List[str] = []
    requirements_report: List[RequirementReport] = []
    _mandatory = {normalize_skill_name(s) for s in (job.mandatory_skills or [])} & set(req_skills_norm) if req_skills_norm else set()
    for skill in req_skills_norm:
        ev_result = find_skill_evidence(text, skill)
        if ev_result:
            ev, confidence, kind, section = ev_result
            _neg_snippet = find_skill_contradiction(text, skill)
            if _neg_snippet:
                # Positive claim AND explicit denial both present: conflict,
                # not a silent match. Zero points (partial), both snippets shown.
                partial_matches.append(PartialMatch(
                    requirement=skill, found=skill,
                    explanation=(
                        f"Contradictory evidence for '{skill}': positive mention («{ev}») "
                        f"also appears explicitly negated («{_neg_snippet}»). Treated as conflicting, not matched."
                    ),
                ))
                evidence_items.append(EvidenceItem(text=ev, section=section, skill=skill, kind=kind, page=_page_of(ev)))
                requirements_report.append(RequirementReport(
                    requirement=skill, category="skill", status="partial", evidence=ev,
                    confidence=confidence, kind=kind, section=section,
                    explanation=f"Contradictory evidence: positively mentioned («{ev}») but also explicitly negated («{_neg_snippet}»). Verify with the candidate.",
                    unified_status="CONFLICTING_EVIDENCE", mandatory=skill in _mandatory, page=_page_of(ev),
                    evidence_category="CONFLICTING", matching_method=skill_matching_method(text, skill),  # type: ignore[arg-type]
                ))
                contradictions.append(f"Contradictory evidence for required skill '{skill}': claimed and explicitly negated in the CV.")
                continue
            matched_req += 1
            matching_skills.append(SkillMatch(skill=skill, evidence=ev, confidence=confidence, kind=kind, section=section, evidence_category=_evidence_category(kind), matching_method=skill_matching_method(text, skill)))
            evidence_items.append(EvidenceItem(text=ev, section=section, skill=skill, kind=kind, page=_page_of(ev)))
            requirements_report.append(RequirementReport(
                requirement=skill, category="skill", status="matched", evidence=ev,
                confidence=confidence, kind=kind, section=section,
                explanation=f"Evidence found for '{skill}'.",
                unified_status="MATCH", mandatory=skill in _mandatory, page=_page_of(ev),
                evidence_category=_evidence_category(kind), matching_method=skill_matching_method(text, skill),  # type: ignore[arg-type]
            ))
        else:
            # Explicitly negated everywhere (H1.4): unverified, and the
            # related-skill fallback must not resurrect it as a partial match.
            explicitly_negated = skill_is_explicitly_negated(text, skill)
            # look for related-but-different
            related_found = None
            related_ev = None
            related_conf = "medium"
            related_kind = "declared"
            related_section = "skills"
            if not explicitly_negated:
                tax = load_taxonomy()
                group = tax.canonical_to_group.get(skill)
                if group:
                    for member in sorted(tax.groups.get(group, set())):
                        if member == skill:
                            continue
                        ev2 = find_skill_evidence(text, member)
                        if ev2:
                            related_found = member
                            related_ev, related_conf, related_kind, related_section = ev2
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
                evidence_items.append(EvidenceItem(text=related_ev, section=related_section, skill=related_found, kind=related_kind, page=_page_of(related_ev)))
                requirements_report.append(RequirementReport(
                    requirement=skill, category="skill", status="partial", evidence=related_ev,
                    kind=related_kind, section=related_section, found=related_found,
                    explanation=f"Related evidence '{related_found}' found, but it is not equivalent to '{skill}'.",
                    unified_status="PARTIAL_MATCH", mandatory=skill in _mandatory, page=_page_of(related_ev),
                    evidence_category=_evidence_category(related_kind), matching_method=skill_matching_method(text, related_found),  # type: ignore[arg-type]
                ))
            elif explicitly_negated:
                unverified_requirements.append(UnverifiedRequirement(
                    requirement=skill,
                    reason=f"The CV explicitly states no experience with '{skill}'; treated as unverified, not confirmed absent.",
                ))
                requirements_report.append(RequirementReport(
                    requirement=skill, category="skill", status="unverified",
                    explanation=f"The CV explicitly states no experience with '{skill}'.",
                    unified_status="NO_EVIDENCE", mandatory=skill in _mandatory, evidence_category="NEGATED",
                ))
            else:
                unverified_requirements.append(UnverifiedRequirement(
                    requirement=skill,
                    reason=f"No clear evidence of '{skill}' was found in the CV text (unverified, not confirmed absent).",
                ))
                requirements_report.append(RequirementReport(
                    requirement=skill, category="skill", status="unverified",
                    explanation=f"No clear evidence of '{skill}' was found in the CV text.",
                    unified_status="NO_EVIDENCE", mandatory=skill in _mandatory, evidence_category="NOT_VERIFIABLE",
                ))

    if req_skills_norm:
        required_skills_score = round((matched_req / len(req_skills_norm)) * 100)
    else:
        # H2.1b (decision D1): no required skills specified -> component is
        # not applicable (null), never a gifted 100. No renormalisation (D2).
        required_skills_score = None

    # --- Preferred skills (bonus) ---
    pref_skills = [normalize_skill_name(s) for s in (job.preferred_skills or []) if s and s.strip()]
    seenp = set(); pref_norm = []
    for s in pref_skills:
        if s not in seenp:
            seenp.add(s); pref_norm.append(s)
    pref_matched = 0
    for skill in pref_norm:
        ev_result = find_skill_evidence(text, skill)
        if ev_result:
            ev, confidence, kind, section = ev_result
            pref_matched += 1
            # add as matching skill if not already present
            if not any(m.skill == skill for m in matching_skills):
                matching_skills.append(SkillMatch(skill=skill, evidence=ev, confidence=confidence, kind=kind, section=section, evidence_category=_evidence_category(kind), matching_method=skill_matching_method(text, skill)))
                evidence_items.append(EvidenceItem(text=ev, section=section, skill=skill, kind=kind, page=_page_of(ev)))
    preferred_bonus = min(PREFERRED_BONUS_MAX, pref_matched * PREFERRED_BONUS_PER_MATCH)

    # --- Experience ---
    years, years_ev, role_notes = detect_years_of_experience(text, job)
    required_years = infer_required_years(job.experience_level)
    experience_analysis: List[ExperienceAnalysis] = []

    # Report unrelated roles explicitly
    unrelated_notes = [n for n in role_notes if n.get("status") == "not_related"]
    relevant_notes = [n for n in role_notes if n.get("status") == "relevant"]

    def _merge_unrelated(notes: List[Dict[str, str]]) -> Optional[ExperienceAnalysis]:
        if not notes:
            return None
        # Merge into ONE entry listing ranges/titles
        labels = []
        for n in notes:
            label = n.get("label") or n.get("years") or ""
            if not label:
                ev = (n.get("evidence") or "").strip()
                label = ev[:50] if ev else "role"
            labels.append(label)
        # de-dupe labels preserving order
        seen_l = set(); labels_u = []
        for l in labels:
            if l not in seen_l:
                seen_l.add(l); labels_u.append(l)
        note = "Not related to this role: " + "; ".join(labels_u[:6]) + "."
        # Evidence: prefer a real substring that contains title+years; else first evidence
        evidence = ""
        for n in notes:
            ev = (n.get("evidence") or "").strip()
            if ev and ev in original_text:
                evidence = ev
                break
        # try to find a combined real substring "title ... (years)" in original text
        for n in notes:
            title = (n.get("title") or "").strip()
            years = (n.get("years") or "").strip()
            if not title or not years:
                continue
            # look for a line containing both
            for line in original_text.splitlines():
                if title.lower()[:20] in line.lower() and years.split("-")[0] in line:
                    # make a short real substring window around title
                    idx = line.lower().find(title.lower()[:20])
                    if idx >= 0:
                        # take a compact window
                        candidate = line.strip()
                        if len(candidate) <= 80 and candidate in original_text:
                            evidence = candidate
                            break
                        # trim
                        start = max(0, idx)
                        end = min(len(line), start + 80)
                        candidate = line[start:end].strip()
                        if candidate in original_text:
                            evidence = candidate
                            break
            if evidence and title.lower()[:15] in evidence.lower():
                break
        if evidence and len(evidence) > 80:
            evidence = evidence[:80].rstrip()
        if evidence and evidence not in original_text:
            evidence = ""
        return ExperienceAnalysis(
            required_level=job.experience_level or "not specified",
            detected_years=None,
            status="unverified",
            evidence=evidence,
            note=note,
        )

    merged_unrelated = _merge_unrelated(unrelated_notes)
    if merged_unrelated and merged_unrelated.evidence:
        evidence_items.append(EvidenceItem(text=merged_unrelated.evidence, section="experience", kind="experience"))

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
        if merged_unrelated:
            experience_analysis.append(merged_unrelated)
    elif years is None:
        # No relevant experience evidenced
        experience_score = None  # unverified component -> null
        if unrelated_notes:
            note = "Experience date ranges were found, but the roles appear not related to this job. No relevant experience was evidenced; marked as unverified (no points). " + (merged_unrelated.note if merged_unrelated else "")
        else:
            note = "Could not reliably detect relevant years of experience from the CV text. Marked as unverified (no points)."
        experience_analysis.append(ExperienceAnalysis(
            required_level=job.experience_level or "not specified",
            detected_years=None,
            status="unverified",
            evidence=years_ev or (merged_unrelated.evidence if merged_unrelated else ""),
            note=note,
        ))
        unverified_requirements.append(UnverifiedRequirement(
            requirement=f"Experience level: {job.experience_level or 'unspecified'}",
            reason="Relevant experience could not be verified from the CV text.",
        ))
        # no separate duplicate entries
    else:
        if years_ev:
            evidence_items.append(EvidenceItem(text=years_ev, section="experience", kind="experience"))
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
        if merged_unrelated:
            experience_analysis.append(merged_unrelated)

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
            evidence_items.append(EvidenceItem(text=ev, section="education", kind="declared"))
        # H1.4 proximity: planned/in-progress markers count only on the line
        # containing the education evidence itself (see matcher helper).
        line_status = detect_education_line_status(text, ev) if ev else "completed"
        in_progress = line_status == "in_progress"
        planned = line_status == "planned"

        if planned and status in ("matched", "partial"):
            # Planned/future studies are neither completed nor in progress:
            # unverified, no points — and not presented as confirmed absent.
            education_score = None
            note = (
                f"Education evidence aligns with '{edu_req}', but appears planned for the future "
                f"(not completed or in progress); marked unverified (no points)."
            )
            status = "unverified"
            unverified_requirements.append(UnverifiedRequirement(
                requirement=f"Education: {edu_req}",
                reason="The matching education mention appears planned for the future, not completed or in progress.",
            ))
        elif status == "matched":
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
    # Recruiter calibration (full pass): job-specific weights only when fully
    # valid (all components present, each in [0,1], sum == 1.0); otherwise the
    # historical weights apply. Calibration is recorded in scoring_config.
    _weights = dict(WEIGHTS)
    _weights_source = "default"
    if job.scoring_weights:
        try:
            _cand = {k: float(job.scoring_weights.get(k, 0.0)) for k in WEIGHTS}
            if all(0.0 <= v <= 1.0 for v in _cand.values()) and abs(sum(_cand.values()) - 1.0) < 0.001:
                _weights = _cand
                _weights_source = "job"
        except Exception:
            pass
    if _weights_source == "default" and job.calibration_template:
        _weights_source = f"template:{job.calibration_template}"

    # Unverified components are null and contribute no points (as documented).
    def _score_val(v: Optional[int]) -> int:
        return _clamp(v) if v is not None else 0

    breakdown = ScoreBreakdown(
        required_skills=_clamp(required_skills_score) if required_skills_score is not None else None,
        experience=_clamp(experience_score) if experience_score is not None else None,
        education=_clamp(education_score) if education_score is not None else None,
        preferred_bonus=int(preferred_bonus),
    )
    raw_score = (
        _score_val(breakdown.required_skills) * _weights["required_skills"]
        + _score_val(breakdown.experience) * _weights["experience"]
        + _score_val(breakdown.education) * _weights["education"]
    )
    final_score = _clamp(round(raw_score + preferred_bonus), 0, 100)

    # --- Coverage reporting (H2.1a, additive; does not change the score) ---
    component_coverage: Dict[str, str] = {
        "required_skills": "measured" if req_skills_norm else "unspecified",
        "experience": (
            "measured" if experience_score is not None
            else ("unverified" if (job.experience_level or "").strip() else "unspecified")
        ),
        "education": (
            "measured" if education_score is not None
            else ("unverified" if edu_req else "unspecified")
        ),
    }
    _applicable_weight = sum(
        _weights[name] for name, status in component_coverage.items() if status != "unspecified"
    )
    _measured_weight = sum(
        _weights[name] for name, status in component_coverage.items() if status == "measured"
    )
    score_coverage = round(_measured_weight / _applicable_weight, 4) if _applicable_weight > 0 else None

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
    if injection.detections:
        neutralized = [d for d in injection.detections if d.action == "neutralized"]
        reported_only = [d for d in injection.detections if d.action != "neutralized"]
        langs = sorted({d.language for d in injection.detections if d.language in ("en", "fr")})
        parts = []
        if neutralized:
            parts.append(
                f"{len(neutralized)} instruction-like segment(s) were detected and neutralized"
                f" (injection safety; CV text is untrusted data)"
            )
        if reported_only:
            parts.append(
                f"{len(reported_only)} documentary mention(s) were noted but not removed"
            )
        if langs:
            parts.append(f"detected language(s): {', '.join(langs)}")
        limitations.append("Prompt-injection scan: " + "; ".join(parts) + ".")
    if document_quality.status == "LIMITED":
        limitations.append(
            "Document quality is LIMITED ("
            + ", ".join(document_quality.reasons)
            + "): the extracted text may be incomplete or noisy; interpret this analysis with caution."
        )
    elif document_quality.status == "UNRELIABLE":
        limitations.append(
            "Document quality is UNRELIABLE ("
            + ", ".join(document_quality.reasons)
            + "): the extracted text is not reliable enough for a dependable analysis."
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
    if any(d.action == "neutralized" for d in injection.detections):
        summary_parts.append("Instruction-like CV content was ignored.")
    if document_quality.status != "OK":
        summary_parts.append(f"Document quality: {document_quality.status}.")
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

    # --- Per-requirement report, gaps, interview questions (full pass) ---
    detected_language = detect_language(original_text)
    # Unified status model: a component the job does not specify is
    # NOT_APPLICABLE (not a gap, not evidence against the candidate). It is
    # reported as a row so every component has a consistent status, and it
    # never produces a gap or interview question below.
    if not req_skills_norm:
        requirements_report.insert(0, RequirementReport(
            requirement="(no required skills specified)", category="skill", status="unverified",
            explanation="The job specifies no required skills; this component is not applicable.",
            unified_status="NOT_APPLICABLE",
        ))
    if not (job.experience_level or "").strip():
        requirements_report.append(RequirementReport(
            requirement="Experience (unspecified)", category="experience", status="unverified",
            explanation="The job specifies no experience level; this component is not applicable.",
            unified_status="NOT_APPLICABLE",
        ))
    if not edu_req:
        requirements_report.append(RequirementReport(
            requirement="Education (unspecified)", category="education", status="unverified",
            explanation="The job specifies no education requirement; this component is not applicable.",
            unified_status="NOT_APPLICABLE",
        ))
    if (job.experience_level or "").strip():
        if any(e.status == "matched" for e in experience_analysis):
            exp_status = "matched"
        elif any(e.status == "partial" for e in experience_analysis):
            exp_status = "partial"
        else:
            exp_status = "unverified"
        exp_entry = next((e for e in experience_analysis if e.status == exp_status), experience_analysis[0] if experience_analysis else None)
        exp_evidence = (exp_entry.evidence if exp_entry else "") or ""
        exp_unified = (
            "MATCH" if exp_status == "matched"
            else "PARTIAL_MATCH" if exp_status == "partial"
            else ("NOT_VERIFIABLE" if document_quality.status in ("LIMITED", "UNRELIABLE") else "NO_EVIDENCE")
        )
        requirements_report.append(RequirementReport(
            requirement=f"Experience ({job.experience_level})", category="experience", status=exp_status,  # type: ignore[arg-type]
            evidence=exp_evidence,
            explanation=(exp_entry.note if exp_entry else ""),
            unified_status=exp_unified, page=_page_of(exp_evidence),
        ))
    if edu_req:
        edu_entry = education_analysis[0] if education_analysis else None
        edu_note = edu_entry.note if edu_entry else ""
        edu_unified = (
            "MATCH" if (edu_entry and edu_entry.status == "matched")
            else "PARTIAL_MATCH" if (edu_entry and edu_entry.status == "partial")
            else ("NOT_VERIFIABLE" if "planned" in edu_note.lower() else "NO_EVIDENCE")
        )
        requirements_report.append(RequirementReport(
            requirement=f"Education ({edu_req})", category="education",
            status=(edu_entry.status if edu_entry else "unverified"),  # type: ignore[arg-type]
            evidence=(edu_entry.evidence if edu_entry else "") or "",
            explanation=edu_note,
            unified_status=edu_unified, page=_page_of(edu_entry.evidence if edu_entry else ""),
        ))

    # --- Certification & language requirements (display rows, zero points) ---
    def _norm_name(s) -> str:
        return " ".join(str(s).lower().split())

    _cert_raw = extract_certifications(text)
    for _cert_req in (job.certifications or [])[:10]:
        _hit = next((c for c in _cert_raw
                     if _norm_name(_cert_req) and (_norm_name(_cert_req) in _norm_name(c.get("name", ""))
                                                   or _norm_name(c.get("name", "")) in _norm_name(_cert_req))), None)
        requirements_report.append(RequirementReport(
            requirement=f"Certification: {_cert_req}", category="certification",
            status="matched" if _hit else "unverified",
            evidence=(_hit or {}).get("evidence", ""),
            explanation=(f"Certification evidenced in the CV («{(_hit or {}).get('evidence', '')}»)."
                         if _hit else "No matching certification found in the CV text (unverified, not confirmed absent)."),
            unified_status="MATCH" if _hit else "NO_EVIDENCE",
            evidence_category="EXPERIENCE_DEMONSTRATED" if _hit else "NOT_VERIFIABLE",  # type: ignore[arg-type]
            page=_page_of((_hit or {}).get("evidence", "")),
        ))
    _lang_raw = extract_languages(text)
    for _lang_req in (job.languages or [])[:10]:
        _want = _norm_name(_lang_req).split()[0] if _norm_name(_lang_req) else ""
        _hit = next((c for c in _lang_raw
                     if _want and _want in _norm_name(c.get("name", ""))), None)
        requirements_report.append(RequirementReport(
            requirement=f"Language: {_lang_req}", category="language",
            status="matched" if _hit else "unverified",
            evidence=(_hit or {}).get("evidence", ""),
            explanation=(f"Language evidenced in the CV («{(_hit or {}).get('evidence', '')}»)."
                         if _hit else "No matching language found in the CV text (unverified, not confirmed absent)."),
            unified_status="MATCH" if _hit else "NO_EVIDENCE",
            evidence_category="EXPERIENCE_DEMONSTRATED" if _hit else "NOT_VERIFIABLE",  # type: ignore[arg-type]
            page=_page_of((_hit or {}).get("evidence", "")),
        ))

    gaps: List[str] = []
    interview_questions: List[str] = []
    interview_structure: List[InterviewFocus] = []
    _fr = detected_language == "fr"
    _ordered_entries = (
        [e for e in requirements_report if e.unified_status != "NOT_APPLICABLE" and e.mandatory and e.status != "matched"]
        + [e for e in requirements_report if e.unified_status != "NOT_APPLICABLE" and not e.mandatory and e.status != "matched"]
    )
    for entry in _ordered_entries:
        question = ""
        if entry.category == "skill":
            if entry.status == "partial":
                gaps.append(f"Only related evidence for '{entry.requirement}' (found '{entry.found}').")
                question = (
                    f"Pouvez-vous décrire votre expérience avec {entry.requirement} ?" if _fr
                    else f"Can you describe your experience with {entry.requirement}?"
                )
            else:
                gaps.append(f"No verified evidence for required skill '{entry.requirement}'.")
                question = (
                    f"Pouvez-vous décrire un projet où vous avez utilisé {entry.requirement} ?" if _fr
                    else f"Can you describe a project where you used {entry.requirement}?"
                )
        elif entry.category == "experience":
            gaps.append("No verified relevant experience for the stated level.")
            question = (
                "Pouvez-vous décrire votre expérience la plus pertinente et sa durée ?" if _fr
                else "Can you walk me through your most relevant role and its duration?"
            )
        elif entry.category == "education":
            _label = entry.requirement.removeprefix("Education (").removesuffix(")")
            gaps.append(f"Education requirement '{_label}' not verified.")
            question = (
                f"Pouvez-vous nous en dire plus sur votre formation ({_label}) ?" if _fr
                else f"Can you tell us more about your studies ({_label})?"
            )
        if question:
            interview_questions.append(question)
            interview_structure.append(InterviewFocus(
                requirement=entry.requirement, category=entry.category,
                status=entry.status, question=question, mandatory=entry.mandatory,
            ))
    interview_questions = interview_questions[:8]
    interview_structure = interview_structure[:8]

    # Evidence vs verification coverage + global confidence (H2 full pass).
    _evidence_parts: Dict[str, float] = {}
    if req_skills_norm:
        _evidence_parts["required_skills"] = (matched_req + len(partial_matches)) / len(req_skills_norm)
    if component_coverage.get("experience") != "unspecified":
        _evidence_parts["experience"] = 1.0 if component_coverage.get("experience") == "measured" else 0.0
    if component_coverage.get("education") != "unspecified":
        _evidence_parts["education"] = 1.0 if component_coverage.get("education") == "measured" else 0.0
    _evidence_den = sum(_weights[k] for k in _evidence_parts)
    if _evidence_parts and _evidence_den > 0:
        evidence_coverage = round(sum(_weights[k] * v for k, v in _evidence_parts.items()) / _evidence_den, 4)
    elif _evidence_parts:
        # Applicable components carry zero weight under this calibration:
        # fall back to the unweighted mean so coverage stays defined.
        evidence_coverage = round(sum(_evidence_parts.values()) / len(_evidence_parts), 4)
    else:
        evidence_coverage = None
    verification_coverage = score_coverage
    if verification_coverage is None:
        confidence_level = "LOW"
    elif verification_coverage >= 0.99 and (evidence_coverage or 0.0) >= 0.8:
        confidence_level = "HIGH"
    elif verification_coverage >= 0.6 and (evidence_coverage or 0.0) > 0:
        confidence_level = "MEDIUM"
    else:
        confidence_level = "LOW"
    # V2 correction: HIGH must never imply that unassessed criteria were
    # verified. When any component is NOT_APPLICABLE (unspecified), cap
    # confidence at MEDIUM. Coverage/confidence arithmetic is otherwise
    # unchanged (applicable-component semantics preserved, now explicit).
    _applicable_components = [k for k, v in component_coverage.items() if v != "unspecified"]
    _not_applicable_components = [k for k, v in component_coverage.items() if v == "unspecified"]
    if confidence_level == "HIGH" and _not_applicable_components:
        confidence_level = "MEDIUM"

    scoring_config = {
        "weights": {k: round(float(v), 4) for k, v in _weights.items()},
        "mandatory_skills": sorted(_mandatory),
        "template": job.calibration_template or "default",
        "source": _weights_source,
        "scoring_version": SCORING_VERSION,
    }
    # Structured extraction runs on the neutralized, personal-information-
    # stripped text so injected instructions (and stripped personal mentions)
    # can never create roles/achievements.
    experience_roles = [RoleExperience(**r) for r in extract_professional_roles(text, job)]
    _roles_raw = [r.model_dump() for r in experience_roles]
    achievements = [AchievementItem(**a) for a in extract_achievements(text)]
    languages = [CandidateInfoItem(**x) for x in extract_languages(text)]
    certifications = [CandidateInfoItem(**x) for x in extract_certifications(text)]
    projects = [ProjectItem(**x) for x in extract_projects(text)]
    if _stripped_personal:
        limitations.append("informations personnelles non professionnelles ignorées")

    # Full pass 2 (display only — never scored): skill-use domain contexts,
    # candidate domains, target alignment, date-overlap notes, progression,
    # and deterministic responsibility relations.
    _projects_raw = [p.model_dump() for p in projects]
    for _m in matching_skills:
        _m.contexts = skill_domain_contexts(_m.skill, _roles_raw, _projects_raw)
    _edu_text = (education_analysis[0].evidence if education_analysis else "") or ""
    _skills_section_text = "\n".join(
        sec["body"] for sec in _split_sections(text)
        if (sec.get("heading") or "").strip().lower().startswith(("skill", "compétence", "competence", "stack", "outils", "technologies"))
    )
    _declared_skills = [m.skill for m in matching_skills] + [p.found for p in partial_matches]
    if _skills_section_text:
        _declared_skills += _skills_mentioned_in(_skills_section_text, sorted(load_taxonomy().canonicals))
    _declared_skills = list(dict.fromkeys(_declared_skills))
    _cand_domains = candidate_domains(
        _roles_raw, _projects_raw,
        [c.model_dump() for c in certifications], _edu_text, _declared_skills,
    )
    _target_key = classify_job_domain(job.title, job.description, req_skills_norm + pref_norm)
    _dated_roles = [r for r in _roles_raw if r.get("start_year") is not None and r.get("end_year") is not None]
    for _i in range(len(_dated_roles)):
        for _j in range(_i + 1, len(_dated_roles)):
            _ov = min(_dated_roles[_i]["end_year"], _dated_roles[_j]["end_year"]) - \
                  max(_dated_roles[_i]["start_year"], _dated_roles[_j]["start_year"])
            if _ov >= 1:
                contradictions.append(
                    f"Overlapping employments: '{_dated_roles[_i].get('title', '')}' and "
                    f"'{_dated_roles[_j].get('title', '')}' overlap by about {_ov} year(s); "
                    f"verify the dates with the candidate."
                )
    career_progression: List[Dict] = []
    for _r in _roles_raw:
        _t = str(_r.get("title") or "")
        if re.search(r"\b(junior|stagiaire|intern|entry)\b", _t, re.IGNORECASE):
            _hint = "junior"
        elif re.search(r"\b(senior|confirmé|lead|principal|staff|manager|head|chef|directeur)\b", _t, re.IGNORECASE):
            _hint = "senior+"
        else:
            _hint = ""
        career_progression.append({"title": _t, "start_year": _r.get("start_year"), "seniority_hint": _hint})
    _STOPWORDS = {"with", "using", "and", "the", "for", "des", "les", "une", "avec", "dans", "pour", "sur", "est", "are"}
    def _content_tokens(s: str):
        return {t for t in re.findall(r"[a-zà-ÿ]{4,}", (s or "").lower()) if t not in _STOPWORDS}

    _bullets = [b for r in _roles_raw for b in (r.get("responsibilities") or [])] + [a.text for a in achievements]
    responsibility_matches: List[Dict] = []
    for _req_resp in (job.responsibilities or [])[:8]:
        _rt = _content_tokens(str(_req_resp))
        if len(_rt) < 2:
            continue
        for _b in _bullets:
            if len(_rt & _content_tokens(_b)) >= 2:
                responsibility_matches.append({
                    "requirement": str(_req_resp)[:200],
                    "evidence": _b[:160],
                    "match_type": "related",
                })
                break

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
        document_quality=document_quality,
        score_coverage=score_coverage,
        component_coverage=component_coverage,  # type: ignore[arg-type]
        detected_language=detected_language,
        requirements_report=requirements_report,
        gaps=gaps,
        interview_questions=interview_questions,
        confidence_level=confidence_level,  # type: ignore[arg-type]
        evidence_coverage=evidence_coverage,
        verification_coverage=verification_coverage,
        scoring_version=SCORING_VERSION,
        scoring_config=scoring_config,
        experience_roles=experience_roles,
        achievements=achievements,
        languages=languages,
        certifications=certifications,
        projects=projects,
        interview_structure=interview_structure,
        candidate_domains=[DomainProfile(**d) for d in _cand_domains],
        target_domain=domain_label(_target_key) if _target_key else None,
        domain_alignment=domain_alignment_text(_cand_domains, _target_key),
        contradictions=contradictions,
        responsibility_matches=[ResponsibilityMatch(**m) for m in responsibility_matches],
        career_progression=[ProgressionItem(**p) for p in career_progression],
        applicable_components=_applicable_components,
        not_applicable_components=_not_applicable_components,
    )
