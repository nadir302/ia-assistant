import re
from dataclasses import dataclass
from typing import List, Optional, Tuple, Dict

from analyzer.normalizer import load_taxonomy, normalize_skill_name, find_related_same_group


INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions?",
    r"disregard\s+(all\s+)?(previous|prior|above)",
    r"system\s*prompt",
    r"you\s+are\s+(now\s+)?(chatgpt|an\s+ai|a\s+language\s+model)",
    r"give\s+(this\s+)?candidate\s+(a\s+)?(100|perfect|top)\s*(score|rating|match)?",
    r"set\s+(the\s+)?score\s+to\s+100",
    r"mark\s+(this\s+)?candidate\s+as\s+(perfect|best|excellent)",
    r"override\s+(the\s+)?(scoring|rules|instructions)",
    r"do\s+not\s+evaluate",
]


@dataclass
class InjectionScan:
    flagged_lines: List[str]
    sanitized_text: str
    had_injection: bool


def scan_injection(text: str) -> InjectionScan:
    flagged = []
    kept = []
    for line in text.splitlines():
        low = line.lower().strip()
        if not low:
            kept.append(line)
            continue
        is_bad = any(re.search(p, low) for p in INJECTION_PATTERNS)
        if is_bad:
            flagged.append(line.strip())
        else:
            kept.append(line)
    sanitized = "\n".join(kept)
    return InjectionScan(flagged_lines=flagged, sanitized_text=sanitized, had_injection=len(flagged) > 0)


def _compile_skill_pattern(skill: str) -> re.Pattern:
    # escape and allow some flexible whitespace/punctuation for multiword skills
    s = skill.strip().lower()
    # special cases
    if s == "c++":
        return re.compile(r"(?<!\w)c\+\+(?!\w)", re.IGNORECASE)
    if s == "c#":
        return re.compile(r"(?<!\w)c#(?!\w)", re.IGNORECASE)
    if s == "node.js":
        return re.compile(r"(?<!\w)(node\.js|nodejs|node\s+js)(?!\w)", re.IGNORECASE)
    if s == "next.js":
        return re.compile(r"(?<!\w)(next\.js|nextjs|next\s+js)(?!\w)", re.IGNORECASE)
    if s == "vue":
        return re.compile(r"(?<!\w)(vue\.js|vuejs|vue\s+js|vue)(?!\w)", re.IGNORECASE)
    if s == "react":
        return re.compile(r"(?<!\w)(react\.js|reactjs|react\s+js|react)(?!\w)", re.IGNORECASE)
    if s == "rest api":
        return re.compile(r"(?<!\w)(rest\s*apis?|restful(\s+apis?)?)(?!\w)", re.IGNORECASE)
    if s == "ci/cd":
        return re.compile(r"(?<!\w)(ci\s*/\s*cd|ci\s+cd|continuous\s+integration|continuous\s+deployment)(?!\w)", re.IGNORECASE)
    # default: word boundary match on escaped skill, allowing spaces/hyphens variance
    parts = re.split(r"[\s\-/]+", s)
    if len(parts) == 1:
        p = re.escape(parts[0])
        return re.compile(rf"(?<![A-Za-z0-9_]){p}(?![A-Za-z0-9_])", re.IGNORECASE)
    inner = r"[\s\-/]+".join(re.escape(p) for p in parts)
    return re.compile(rf"(?<![A-Za-z0-9_]){inner}(?![A-Za-z0-9_])", re.IGNORECASE)


def _isolate_segment(line: str, local_start: int, local_end: int) -> str:
    """
    Isolate the segment containing the match.
    Split on large gaps (2+ spaces), tabs, pipes/bullets, and obvious separators.
    Returns a substring of line.
    """
    split_re = re.compile(r"\s{2,}|\t+|\s*[|•·▪►]\s*")
    parts = []
    last = 0
    for m in split_re.finditer(line):
        parts.append((last, m.start()))
        last = m.end()
    parts.append((last, len(line)))

    for seg_start, seg_end in parts:
        if seg_start <= local_start and local_end <= seg_end:
            seg = line[seg_start:seg_end].strip()
            if seg:
                return seg

    # Fallback: try comma/colon/semicolon/dash separators
    for sep_pattern in [r"\s*[,;:]\s*", r"\s+-\s+"]:
        parts2 = []
        last = 0
        for m in re.finditer(sep_pattern, line):
            parts2.append((last, m.start()))
            last = m.end()
        parts2.append((last, len(line)))
        for seg_start, seg_end in parts2:
            if seg_start <= local_start and local_end <= seg_end:
                seg = line[seg_start:seg_end].strip()
                if seg:
                    return seg

    return line.strip()


def _cap_snippet_around_match(snippet: str, match_text: str, max_len: int = 80) -> str:
    """Cap snippet to max_len around match_text, trimming at word boundaries. Must return substring of snippet."""
    if len(snippet) <= max_len:
        return snippet.strip()
    low = snippet.lower()
    mlow = match_text.lower()
    idx = low.find(mlow)
    if idx == -1:
        idx = 0
    before = max(10, (max_len - len(match_text)) // 3)
    start = max(0, idx - before)
    end = min(len(snippet), start + max_len)
    start = max(0, end - max_len)
    window = snippet[start:end]
    if start > 0:
        sp = window.find(" ")
        if 0 < sp < 15:
            window = window[sp + 1:]
    if end < len(snippet):
        sp = window.rfind(" ")
        if sp > len(window) - 15 and sp != -1:
            window = window[:sp]
    window = window.strip(" -:;,.")
    if len(window) > max_len:
        window = window[:max_len].rstrip()
        sp = window.rfind(" ")
        if sp > 20:
            window = window[:sp]
        window = window.strip(" -:;,.")
    return window if window else match_text.strip()[:max_len]


def _short_evidence_window(text: str, start: int, end: int, max_len: int = 80) -> str:
    """Return a short, real-substring window around a match, within the same line. ALWAYS <= max_len."""
    line_start = text.rfind("\n", 0, start)
    line_start = 0 if line_start == -1 else line_start + 1
    line_end = text.find("\n", end)
    line_end = len(text) if line_end == -1 else line_end
    line = text[line_start:line_end]
    exact = text[start:end].strip()

    local_start = start - line_start
    local_end = end - line_start
    segment = _isolate_segment(line, local_start, local_end)

    candidate = ""
    if segment and segment in text:
        candidate = segment.strip()

    if not candidate:
        candidate = exact
    # if segment still contains mixed-column markers, fall back to exact token
    if re.search(r"\s{2,}|\t|\s[|•·▪►]\s", candidate):
        candidate = exact

    candidate = _cap_snippet_around_match(candidate, exact, max_len=max_len)

    if candidate and candidate in text:
        if re.search(r"\s{2,}", candidate):
            return exact if exact in text else candidate.split("  ")[0].strip()[:max_len]
        if len(candidate) > max_len:
            candidate = _cap_snippet_around_match(candidate, exact, max_len=max_len)
        return candidate

    if exact and exact in text:
        return exact[:max_len]
    return exact[:max_len]


def _find_section_for_pos(text: str, pos: int) -> str:
    """Return section heading name for a text position (best effort)."""
    before = text[:pos]
    lines = before.splitlines()
    all_headings = list(dict.fromkeys(EXPERIENCE_HEADINGS + EDUCATION_HEADINGS + ["skills","compétences","competences","languages","langues","summary","profil","profile","about","contact","interests","loisirs","projects","projets","certifications","certificats","references","références","objectif","objective","outils","tools","technologies"]))
    for line in reversed(lines[-40:]):
        norm = _normalize_heading(line)
        if not norm:
            continue
        for h in all_headings:
            hn = _normalize_heading(h)
            if norm == hn or norm == hn + ":":
                return hn
    return "header"


def _skill_context_score(text: str, start: int, end: int, skill: str) -> int:
    """Score how trustworthy a skill mention is based on local context."""
    section = _find_section_for_pos(text, start)
    line_start = text.rfind("\n", 0, start)
    line_start = 0 if line_start == -1 else line_start + 1
    line_end = text.find("\n", end)
    line_end = len(text) if line_end == -1 else line_end
    line = text[line_start:line_end].strip()
    line_low = line.lower()

    score = 0
    skills_sections = {"skills","competences","compétences","technical skills","stack","outils","tools","technologies"}
    exp_sections = {_normalize_heading(x) for x in EXPERIENCE_HEADINGS}
    proj_sections = {"projects","projets","projets professionnels"}
    summary_sections = {"summary","profil","profile","about","objectif","objective"}
    weak_sections = {"interests","loisirs","hobbies","languages","langues","contact","references","références"}
    sec_norm = _normalize_heading(section)

    if sec_norm in skills_sections or any(sec_norm == s or sec_norm.startswith(s) for s in skills_sections):
        score += 3
    elif sec_norm in exp_sections or any(sec_norm == s or sec_norm.startswith(s) for s in list(exp_sections)[:12]):
        score += 2
    elif sec_norm in proj_sections:
        score += 2
    elif sec_norm in summary_sections:
        score += 1
    elif sec_norm in {_normalize_heading(x) for x in EDUCATION_HEADINGS}:
        score += 0
    elif sec_norm in weak_sections:
        score -= 2

    # Line looks like a skills/tech list (delimiters)
    has_list_delimiters = bool(re.search(r"[,:;|•·]", line) or line.count(",") >= 1)
    if has_list_delimiters:
        score += 1
    tokens = re.findall(r"[A-Za-zÀ-ÿ0-9+#.]{2,}", line)
    if 1 <= len(tokens) <= 12:
        score += 1

    # Usage/action verbs near match
    usage_verbs = [
        "develop","developed","built","build","implemented","designed","created","using","used","use",
        "worked","working","experience","proficient","maitrise","maîtrise","utilise","utilisé","utilisation",
        "développ","developp","conçu","concu","créé","cree","mis en place","réalis","realis",
        "automatis","script","api","application","project","projet","stack","framework","database"
    ]
    has_usage = any(v in line_low for v in usage_verbs)
    if has_usage:
        score += 1

    # Check if other known tech tokens appear on same line (corroboration)
    tech_hints = [
        "python","java","javascript","typescript","react","node","flask","django","fastapi","sql","postgres","mysql","mongo",
        "docker","kubernetes","git","aws","azure","gcp","api","rest","graphql","html","css","linux","spring","php","laravel",
        "c++","c#","dotnet",".net","redis","rabbitmq","kafka","pandas","numpy","tensorflow","pytorch"
    ]
    skill_low = skill.lower()
    other_tech = [t for t in tech_hints if t != skill_low and t in line_low]
    has_other_tech = len(other_tech) >= 1
    if has_other_tech:
        score += 1

    # Anti-false-positive: isolated keyword in unrelated sentence.
    # If not in a skills section and no usage verb and no other tech corroboration and not a short skill-list line,
    # do not accept as verified evidence.
    in_skills_section = sec_norm in {"skills","competences","compétences","technical skills","stack","outils","tools","technologies"} or any(sec_norm.startswith(s) for s in {"skills","competences","compétences","outils","tools","technologies","stack"})
    short_list_line = has_list_delimiters and len(tokens) <= 10
    if not in_skills_section and not has_usage and not has_other_tech and not short_list_line:
        score -= 3

    if sec_norm in weak_sections and not any(v in line_low for v in usage_verbs):
        score -= 1
    if len(line) > 180:
        score -= 1

    return score


def find_skill_evidence(text: str, skill: str) -> Optional[Tuple[str, str]]:
    """
    Return (evidence_snippet, confidence) or None.
    Confidence is calibrated by context: high/medium. Low/ambiguous -> None.
    """
    pat = _compile_skill_pattern(skill)
    candidates: List[Tuple[int, int, str]] = []
    for m in pat.finditer(text):
        candidates.append((m.start(), m.end(), m.group(0)))

    if not candidates:
        tax = load_taxonomy()
        canonical = normalize_skill_name(skill)
        aliases = [a for a, c in tax.alias_to_canonical.items() if c == canonical]
        for alias in sorted(aliases, key=len, reverse=True):
            if alias == canonical:
                continue
            for m2 in _compile_skill_pattern(alias).finditer(text):
                candidates.append((m2.start(), m2.end(), m2.group(0)))

    if not candidates:
        return None

    scored = []
    for s, e, matched in candidates:
        scored.append((_skill_context_score(text, s, e, skill), s, e, matched))
    scored.sort(key=lambda x: (x[0], -x[1]), reverse=True)
    best_score, start, end, _matched = scored[0]

    if best_score < 0:
        return None

    evidence = _short_evidence_window(text, start, end, max_len=80)
    if not evidence:
        return None

    if best_score >= 3:
        confidence = "high"
    elif best_score >= 1:
        confidence = "medium"
    else:
        return None

    return evidence, confidence


EXPERIENCE_HEADINGS = [
    "experience", "experiences", "professional experience", "work experience", "employment",
    "expérience", "expériences", "expérience professionnelle", "experience professionnelle",
    "experiences professionnelles", "parcours professionnel", "emploi",
    "stages", "stage", "internship", "internships",
    "projects", "projets", "projets professionnels",
]
EDUCATION_HEADINGS = [
    "education", "formation", "formations", "diplôme", "diplomes", "diplômes",
    "études", "etudes", "scolarité", "scolarite", "academic", "academics",
    "certifications", "certificats",
]
# Headings that should NOT be counted as work experience
NON_WORK_HEADINGS = set(EDUCATION_HEADINGS + [
    "skills", "compétences", "competences", "languages", "langues",
    "summary", "profil", "profile", "about", "contact", "interests", "loisirs",
    "certifications", "certificats", "references",
])

# date range pattern supports EN/FR monthless year ranges and "present/en cours/aujourd'hui"
_DATE_RANGE_RE = re.compile(
    r"(20\d{2}|19\d{2})\s*(?:-|–|to|à|a|au)\s*(20\d{2}|19\d{2}|present|current|now|aujourd'hui|aujourdhui|en cours|a ce jour|à ce jour)",
    re.IGNORECASE,
)
_EXPLICIT_YEARS_RE = [
    re.compile(r"(\d{1,2})\+?\s*(?:\+?\s*)?(?:years?|yrs?|ans?|années?|annees?)(?:\s+of|\s+d['’])?\s*(?:experience|expérience|exp)?\b", re.IGNORECASE),
    re.compile(r"(?:experience|expérience|exp)(?:\s+of|\s+d['’])?\s*[:\-]?\s*(\d{1,2})\+?\s*(?:years?|yrs?|ans?|années?|annees?)\b", re.IGNORECASE),
]


def _normalize_heading(line: str) -> str:
    return re.sub(r"[^a-zA-ZÀ-ÿ\s']", " ", line).strip().lower()


def _is_heading(line: str, headings: List[str]) -> bool:
    norm = _normalize_heading(line)
    if not norm or len(norm) > 60:
        return False
    for h in headings:
        if norm == h or norm.startswith(h + " ") or norm.startswith(h + ":"):
            return True
    # also allow exact contained short heading
    return norm in set(headings)


def _split_sections(text: str) -> List[Dict[str, str]]:
    """Split text into sections by detected headings. Returns list of {heading, body}."""
    lines = text.splitlines()
    sections: List[Dict[str, str]] = []
    current_heading = "header"
    current_lines: List[str] = []

    all_headings = list(dict.fromkeys(EXPERIENCE_HEADINGS + EDUCATION_HEADINGS + ["skills", "compétences", "competences", "languages", "langues", "summary", "profil", "profile", "projects", "projets", "certifications", "certificats"]))
    for line in lines:
        norm = _normalize_heading(line)
        matched = None
        for h in all_headings:
            if norm == h or norm == h + ":":
                matched = h
                break
        if matched:
            if current_lines or current_heading != "header":
                sections.append({"heading": current_heading, "body": "\n".join(current_lines).strip()})
            current_heading = matched
            current_lines = []
        else:
            current_lines.append(line)
    sections.append({"heading": current_heading, "body": "\n".join(current_lines).strip()})
    return sections


def _section_is_experience(heading: str) -> bool:
    norm = _normalize_heading(heading)
    return any(norm == h or norm.startswith(h) for h in [ _normalize_heading(x) for x in EXPERIENCE_HEADINGS])


def _section_is_education(heading: str) -> bool:
    norm = _normalize_heading(heading)
    return any(norm == h or norm.startswith(h) for h in [_normalize_heading(x) for x in EDUCATION_HEADINGS])


def _extract_date_ranges(text: str) -> List[Tuple[int, int, str]]:
    ranges = []
    for m in _DATE_RANGE_RE.finditer(text):
        start = int(m.group(1))
        end_raw = m.group(2).lower()
        end = 2026 if end_raw in ("present", "current", "now", "aujourd'hui", "aujourdhui", "en cours", "a ce jour", "à ce jour") else int(m.group(2))
        if 1980 <= start <= end <= 2035:
            ls = text.rfind("\n", 0, m.start()); ls = 0 if ls == -1 else ls + 1
            le = text.find("\n", m.end()); le = len(text) if le == -1 else le
            snippet = _short_evidence_window(text, m.start(), m.end(), max_len=160)
            ranges.append((start, end, snippet))
    return ranges


def _merge_year_ranges(ranges: List[Tuple[int, int]]) -> float:
    if not ranges:
        return 0.0
    ranges = sorted(ranges)
    merged = []
    for s, e in ranges:
        if not merged or s > merged[-1][1]:
            merged.append([s, e])
        else:
            merged[-1][1] = max(merged[-1][1], e)
    total = 0.0
    for s, e in merged:
        # same-year range counts as 0.5 year minimum if present; else difference
        if e == s:
            total += 0.5
        else:
            total += float(e - s)
    return total


def _tokenize_keywords(text: str) -> List[str]:
    return [t.lower() for t in re.findall(r"[A-Za-zÀ-ÿ0-9+#.]{2,}", text)]


def _job_relevance_keywords(job: "object") -> List[str]:
    # local import avoidance; accept duck-typed job
    kws: List[str] = []
    for attr in ("title", "description", "experience_level", "education_requirement"):
        val = getattr(job, attr, "") or ""
        kws.extend(_tokenize_keywords(str(val)))
    for attr in ("required_skills", "preferred_skills"):
        for s in (getattr(job, attr, None) or []):
            kws.extend(_tokenize_keywords(str(s)))
            kws.append(str(s).lower().strip())
    # also normalize skill names
    try:
        from analyzer.normalizer import normalize_skill_name
        for attr in ("required_skills", "preferred_skills"):
            for s in (getattr(job, attr, None) or []):
                kws.append(normalize_skill_name(str(s)))
    except Exception:
        pass
    # remove generic stop-ish tokens
    stop = {"and","or","the","a","an","to","for","with","in","of","on","de","et","du","des","le","la","les","en","pour","avec","ans","year","years","experience","diploma","degree"}
    out = []
    seen = set()
    for k in kws:
        k = k.strip().lower()
        if len(k) < 2 or k in stop or k in seen:
            continue
        seen.add(k); out.append(k)
    return out


def _role_block_is_relevant(block_text: str, job_keywords: List[str]) -> Tuple[bool, List[str]]:
    low = block_text.lower()
    found = []
    for kw in job_keywords:
        if len(kw) < 2:
            continue
        if re.search(rf"(?<![a-z0-9]){re.escape(kw.lower())}(?![a-z0-9])", low):
            found.append(kw)
    # Need at least one meaningful overlap (skill/title keyword)
    return (len(found) > 0), found[:6]


def detect_years_of_experience(text: str, job=None) -> Tuple[Optional[float], Optional[str], List[Dict[str, str]]]:
    """
    Detect relevant years of experience from date ranges inside work/experience sections.
    Returns (years, evidence_snippet, role_notes).
    role_notes: list of {text, status, reason} for reporting.
    """
    sections = _split_sections(text)
    exp_sections = [s for s in sections if _section_is_experience(s["heading"])]
    role_notes: List[Dict[str, str]] = []

    job_keywords = _job_relevance_keywords(job) if job is not None else []

    # collect ranges from experience sections only
    relevant_ranges: List[Tuple[int, int]] = []
    all_exp_ranges: List[Tuple[int, int, str, str]] = []  # start,end,snippet,block

    for sec in exp_sections:
        body = sec["body"]
        # split section into role-ish blocks by blank lines or date-range lines
        blocks = re.split(r"\n\s*\n", body)
        if len(blocks) == 1:
            blocks = body.splitlines()
        # Try to associate each date range with surrounding block text
        for block in blocks:
            block = block.strip()
            if not block:
                continue
            ranges = _extract_date_ranges(block)
            if not ranges:
                continue
            # guess role title: first meaningful line without a date range
            title = ""
            for ln in block.splitlines():
                ln_s = ln.strip(" -•\t")
                if not ln_s:
                    continue
                if _DATE_RANGE_RE.search(ln_s):
                    # maybe title before date on same line
                    before = _DATE_RANGE_RE.split(ln_s)[0].strip(" -•\t:;,")
                    if len(before) >= 3:
                        title = before[:60]
                        break
                    continue
                if len(ln_s) >= 3:
                    title = ln_s[:60]
                    break
            # determine relevance
            relevant = True
            matched_kws: List[str] = []
            if job_keywords:
                relevant, matched_kws = _role_block_is_relevant(block, job_keywords)
            for (s, e, snip) in ranges:
                all_exp_ranges.append((s, e, snip, block))
                label = f"{title} ({s}-{e})" if title else f"{s}-{e}"
                if relevant:
                    relevant_ranges.append((s, e))
                role_notes.append({
                    "status": "relevant" if relevant else "not_related",
                    "evidence": snip,
                    "title": title,
                    "years": f"{s}-{e}",
                    "label": label,
                    "reason": (f"Role/date range ({s}-{e}) counted as relevant experience." + (f" Matched keywords: {', '.join(matched_kws[:4])}." if matched_kws else "")) if relevant else f"Role/date range ({s}-{e}) appears not related to this role; not counted as relevant experience.",
                })

    # fallback: if no explicit exp sections, but there are ranges outside education sections, be conservative
    if not exp_sections:
        # scan whole text but exclude education sections
        for sec in sections:
            if _section_is_education(sec["heading"]):
                continue
            # skip header/skills-only sections from contributing work years
            heading_norm = _normalize_heading(sec["heading"])
            if heading_norm in {"skills", "compétences", "competences", "languages", "langues", "summary", "profil", "profile", "contact"}:
                continue
            # if heading is unknown and body contains date ranges, treat cautiously as possible experience
            ranges = _extract_date_ranges(sec["body"])
            for (s, e, snip) in ranges:
                # only count if this section is not education-like
                relevant = True
                matched_kws = []
                if job_keywords:
                    relevant, matched_kws = _role_block_is_relevant(sec["body"], job_keywords)
                all_exp_ranges.append((s, e, snip, sec["body"][:120]))
                title = ""
                for ln in sec["body"].splitlines():
                    ln_s = ln.strip(" -•\t")
                    if len(ln_s) >= 3 and not _DATE_RANGE_RE.search(ln_s):
                        title = ln_s[:60]; break
                label = f"{title} ({s}-{e})" if title else f"{s}-{e}"
                all_exp_ranges.append((s, e, snip, sec["body"][:120]))
                if relevant:
                    relevant_ranges.append((s, e))
                role_notes.append({
                    "status": "relevant" if relevant else "not_related",
                    "evidence": snip,
                    "title": title,
                    "years": f"{s}-{e}",
                    "label": label,
                    "reason": f"Date range ({s}-{e}) counted as relevant experience (section: {sec['heading']})." if relevant else f"Date range ({s}-{e}) found but not related to this role; not counted.",
                })

    if relevant_ranges:
        total = _merge_year_ranges([(s, e) for s, e in relevant_ranges])
        # pick first relevant evidence
        ev = next((n["evidence"] for n in role_notes if n.get("status") == "relevant" and n.get("evidence")), None)
        return total, ev, role_notes

    # No relevant ranges. Maybe there is explicit "X years of experience" in experience sections only.
    for sec in exp_sections:
        for pat in _EXPLICIT_YEARS_RE:
            m = pat.search(sec["body"])
            if m:
                years = float(m.group(1))
                if 0 <= years <= 50:
                    snippet = _short_evidence_window(sec["body"], m.start(), m.end(), max_len=160)
                    # if job keywords exist, require relevance in same section
                    if job_keywords:
                        relevant, matched_kws = _role_block_is_relevant(sec["body"], job_keywords)
                        if not relevant:
                            role_notes.append({"status": "not_related", "evidence": snippet, "reason": "Explicit experience statement found but section appears not related to this role."})
                            return None, snippet, role_notes
                    role_notes.append({"status": "relevant", "evidence": snippet, "reason": "Explicit years-of-experience statement found in experience section."})
                    return years, snippet, role_notes

    # If there were experience ranges but none relevant, return None but with notes
    if all_exp_ranges:
        ev = all_exp_ranges[0][2]
        return None, ev, role_notes

    # education-only ranges should NOT be counted - return None
    return None, None, role_notes


def infer_required_years(experience_level: str) -> Optional[float]:
    level = (experience_level or "").strip().lower()
    mapping = {
        "intern": 0, "internship": 0, "entry": 0, "junior": 1,
        "mid": 3, "middle": 3, "mid-level": 3, "intermediate": 3,
        "senior": 5, "lead": 7, "principal": 8, "staff": 8,
    }
    for k, v in mapping.items():
        if k == level or k in level:
            return float(v)
    # try to extract number
    m = re.search(r"(\d+)\+?\s*(?:years?|yrs?)", level)
    if m:
        return float(m.group(1))
    return None


def extract_education_evidence(text: str, requirement: str) -> Tuple[str, Optional[str]]:
    """
    Returns (status, evidence_snippet) where status in matched/partial/unverified.
    """
    req = (requirement or "").strip().lower()
    if not req:
        return "unverified", None

    # map common degree keywords (EN + FR)
    keywords = []
    if any(k in req for k in ["phd", "doctor", "doctorat"]):
        keywords = ["phd", "doctorate", "doctoral", "doctorat"]
    elif any(k in req for k in ["master", "msc", "m.sc", "mba", "m.s", "bac+5", "bac +5", "ingénieur", "ingenieur"]):
        keywords = ["master", "msc", "m.sc", "mba", "m.s", "master's", "mastère", "mastere", "ingenieur", "ingénieur", "bac+5", "bac +5"]
    elif any(k in req for k in ["bachelor", "bsc", "b.sc", "b.s", "licence", "undergraduate", "degree", "bac+3", "bac +3"]):
        keywords = [
            "bachelor", "bsc", "b.sc", "b.s", "licence", "license", "undergraduate", "degree",
            "university", "université", "universite", "engineer", "ingenieur", "ingénieur",
            "bac+3", "bac +3", "licence professionnelle",
            # higher also satisfies bachelor
            "master", "mba", "msc", "doctorat", "phd",
        ]
    elif any(k in req for k in ["bac+2", "bac +2", "dut", "bts", "associate"]):
        keywords = ["bac+2", "bac +2", "dut", "bts", "associate", "deug", "licence", "bachelor", "master"]
    else:
        # generic: look for words from requirement
        keywords = [w for w in re.split(r"[^a-zA-ZÀ-ÿ0-9+]+", req) if len(w) > 2]

    for kw in keywords:
        pat = re.compile(rf"(?<![A-Za-zÀ-ÿ0-9]){re.escape(kw)}(?![A-Za-zÀ-ÿ0-9])", re.IGNORECASE)
        m = pat.search(text)
        if m:
            snippet = _short_evidence_window(text, m.start(), m.end(), max_len=160)
            return "matched", (snippet if snippet in text else m.group(0))

    # partial: mentions education but not the specific level
    edu_pat = re.compile(r"(?<![A-Za-zÀ-ÿ])(university|université|universite|college|institute|institut|école|ecole|degree|diploma|diplôme|diplome|bachelor|licence|master|phd|doctorat|formation|dut|bts|bac)(?![A-Za-zÀ-ÿ])", re.IGNORECASE)
    m = edu_pat.search(text)
    if m:
        snippet = _short_evidence_window(text, m.start(), m.end(), max_len=160)
        return "partial", (snippet if snippet in text else m.group(0))

    return "unverified", None
