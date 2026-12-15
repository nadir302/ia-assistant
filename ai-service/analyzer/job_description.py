"""Natural-language job description analysis (deterministic, evidence-based).

Given a free-text posting, extract structured *draft* requirements. Every
extracted item carries an exact snippet of the posting text as evidence;
nothing is invented and nothing becomes mandatory automatically — the
recruiter reviews the draft in the job form before saving. Skills found
after preference markers ("preferred", "nice to have", "souhaité", "atouts")
are classified preferred; everything else explicit is required-draft.
"""

import re
from typing import Dict, List, Optional

from analyzer.matcher import _compile_skill_pattern
from analyzer.normalizer import load_taxonomy
from analyzer.domains import classify_job_domain

_WORD_NUMBERS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6,
}

_PREFERRED_MARKERS = [
    "preferred", "nice to have", "bonus", "would be a plus", "a plus",
    "souhait", "atout", "optional", "un plus",
]

_CERT_PATTERNS = [
    r"\b(?:AWS|Azure|Google Cloud|GCP|Cisco|CCNA|CCNP|PMP|Scrum|ITIL|CompTIA|Kubernetes|Docker|Oracle|Microsoft|MongoDB|PostgreSQL|Scrum\.org)\b[^\n,;]{0,30}?\bcertif\w*",
    r"\bcertif\w*\s+(?:en|in|sur|on)?\s*[A-Z][\w .+-]{1,30}",
    r"\b(?:CCNA|CCNP|PMP|CAPM|CISSP|CEH|OCP|MCSA|MCSE|AZ-104|AZ-204|SAA|CKA|CKAD)\b",
]

# Folded (unaccented) forms — compared against _fold_for_detection output.
_KNOWN_LANG_NAMES = [
    "francais", "french", "anglais", "english", "arabe", "arabic", "espagnol",
    "spanish", "allemand", "german", "italien", "italian", "portugais",
    "portuguese",
]


def _snippet(text: str, start: int, end: int, max_len: int = 80) -> str:
    lo = max(0, start - 20)
    window = text[lo:end + 20]
    window = " ".join(window.split())
    return window[:max_len]


def _detect_title(text: str) -> str:
    for pat in (
        r"(?:looking for|we are hiring|we're hiring|recruiting|hiring)\s+(?:a|an|the)?\s*([^\n.,:;]{3,60})",
        r"(?:nous cherchons|recrutons|recherchons)\s+(?:un|une|le|la)?\s*([^\n.,:;]{3,60})",
        r"(?:job title|position|titre du poste|poste)\s*[:\-]\s*([^\n]{3,60})",
    ):
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            title = " ".join(m.group(1).split()).strip(" -:")
            # Cut trailing descriptive clauses ("... with strong X skills and at least...")
            title = re.split(r"\s+(?:with|having|who)\s+", title, flags=re.IGNORECASE)[0].strip()
            return title[:60]
    for line in text.splitlines():
        stripped = line.strip(" -*•\t")
        if stripped and len(stripped) <= 60 and not stripped.endswith(":"):
            return stripped[:60]
    return ""


def _detect_seniority(text: str) -> str:
    low = text.lower()
    for label, words in (
        ("lead", ["technical lead", "team lead", "lead developer", "chef d'équipe", "directeur technique"]),
        ("senior", ["senior", "sénior", "confirmé", "experienced developer", "expert"]),
        ("junior", ["junior", "débutant", "entry-level", "entry level", "graduate"]),
        ("intern", ["intern", "internship", "stagiaire", "stage"]),
    ):
        if any(w in low for w in words):
            return label
    return ""


def _preferred_spans(text: str) -> List[tuple]:
    spans = []
    low = text.lower()
    for marker in _PREFERRED_MARKERS:
        idx = low.find(marker)
        while idx != -1:
            spans.append((idx, idx + len(marker)))
            idx = low.find(marker, idx + 1)
    return spans


def _in_spans(pos: int, spans: List[tuple]) -> bool:
    return any(start <= pos < end + 400 for start, end in spans)


def _detect_skills(text: str) -> tuple:
    tax = load_taxonomy()
    spans = _preferred_spans(text)
    required: Dict[str, str] = {}
    preferred: Dict[str, str] = {}
    for canonical in sorted(tax.canonicals):
        terms = [canonical] + [a for a, c in tax.alias_to_canonical.items()
                                if c == canonical and a != canonical]
        hit = None
        for term in terms:
            m = _compile_skill_pattern(term).search(text)
            if m:
                hit = m
                break
        if not hit:
            continue
        snippet = _snippet(text, hit.start(), hit.end())
        if _in_spans(hit.start(), spans):
            preferred.setdefault(canonical, snippet)
        else:
            required.setdefault(canonical, snippet)
    for skill in list(preferred):
        if skill in required:
            del preferred[skill]
    return required, preferred


def _detect_experience_years(text: str) -> Optional[int]:
    m = re.search(
        r"(?:at least|minimum|min\.?|au moins|minimum de|\+12?\s*)?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?|ans)\b",
        text, re.IGNORECASE,
    )
    if m:
        try:
            return int(m.group(1))
        except ValueError:
            return None
    m = re.search(
        r"(?:at least|minimum|au moins)\s+(one|two|three|four|five|six|un|une|deux|trois|quatre|cinq|six)\s+(?:years?|ans)\b",
        text, re.IGNORECASE,
    )
    if m:
        return _WORD_NUMBERS.get(m.group(1).lower())
    return None


def _detect_education(text: str) -> str:
    low = text.lower()
    if any(k in low for k in ("phd", "doctorat", "doctorate")):
        return "PhD"
    if any(k in low for k in ("master", "m.sc", "msc", "mba", "bac+5", "ingénieur", "ingenieur")):
        return "Master"
    if any(k in low for k in ("bachelor", "licence", "b.sc", "bsc", "bac+3", "undergraduate")):
        return "Licence"
    if any(k in low for k in ("bac+2", "bts", "dut", "associate")):
        return "bac+2"
    return ""


def _detect_certifications(text: str) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    seen = set()
    for pat in _CERT_PATTERNS:
        for m in re.finditer(pat, text, re.IGNORECASE):
            name = " ".join(m.group(0).split()).strip(" ,;")[:60]
            key = name.lower()
            if name and key not in seen:
                seen.add(key)
                out.append({"name": name, "evidence": _snippet(text, m.start(), m.end())})
            if len(out) >= 6:
                return out
    return out


def _detect_languages(text: str) -> List[Dict[str, str]]:
    from analyzer.matcher import _fold_for_detection
    out: List[Dict[str, str]] = []
    seen = set()
    for line in text.splitlines():
        folded = _fold_for_detection(line, leet=False)
        if not any(marker in folded for marker in ("langue", "language", "linguist")):
            continue
        for token in re.split(r"[,;•·/\n]", line):
            name = token.strip(" -*:\t")
            # Drop a leading "Langues:/Languages:" label polluting the token.
            name = re.sub(r"^(?:langues?|languages?|language|langue)\s*[:\-–—]\s*", "", name, flags=re.IGNORECASE).strip(" -*:\t")
            folded_token = _fold_for_detection(name, leet=False)
            cleaned = folded_token.strip(" .")
            first = cleaned.split()[0] if cleaned.split() else ""
            if cleaned in _KNOWN_LANG_NAMES:
                display = name.strip(" .")
            elif first in _KNOWN_LANG_NAMES:
                display = name.split()[0].strip(" .") if name.split() else name
            else:
                continue
            if display.lower() not in seen:
                seen.add(display.lower())
                out.append({"name": display, "evidence": line.strip()[:160]})
    return out[:6]


def _detect_responsibilities(text: str) -> List[str]:
    out: List[str] = []
    in_section = False
    for line in text.splitlines():
        stripped = line.strip()
        low = stripped.lower()
        if re.search(r"(responsibilities|missions|tasks|what you will do|vos missions|responsabilités)", low) and len(stripped) < 80:
            in_section = True
            continue
        if in_section:
            if re.match(r"^[-•*]\s+", stripped):
                item = re.sub(r"^[-•*]\s+", "", stripped)[:200]
                if item and len(out) < 10:
                    out.append(item)
            elif stripped and len(stripped) > 3 and not stripped[0].isupper() is False:
                pass
            elif stripped == "":
                continue
            elif re.match(r"^[A-ZÀ-Ÿ][^:]{2,40}:$", stripped):
                in_section = False
    return out


def analyze_job_description(text: str) -> Dict:
    """Extract a recruiter-reviewable draft from free-text JD (FR/EN)."""
    req, pref = _detect_skills(text)
    years = _detect_experience_years(text)
    seniority = _detect_seniority(text)
    if years is None and seniority:
        years_map = {"intern": 0, "junior": 1, "senior": 5, "lead": 7}
        years = years_map.get(seniority)
    domain_key = classify_job_domain(_detect_title(text), text, list(req) + list(pref))
    return {
        "detected_title": _detect_title(text),
        "seniority": seniority,
        "domain": domain_key or "",
        "required_skills": [{"skill": s, "evidence": req[s]} for s in sorted(req)],
        "preferred_skills": [{"skill": s, "evidence": pref[s]} for s in sorted(pref)],
        "certifications": _detect_certifications(text),
        "languages": _detect_languages(text),
        "min_experience_years": years,
        "education_requirement": _detect_education(text),
        "responsibilities": _detect_responsibilities(text),
    }
