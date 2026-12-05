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


def find_skill_evidence(text: str, skill: str) -> Optional[str]:
    """Return a real substring from text that evidences the skill, or None."""
    pat = _compile_skill_pattern(skill)
    m = pat.search(text)
    if not m:
        # also try aliases from taxonomy
        tax = load_taxonomy()
        canonical = normalize_skill_name(skill)
        # find aliases mapping to this canonical
        aliases = [a for a, c in tax.alias_to_canonical.items() if c == canonical]
        for alias in sorted(aliases, key=len, reverse=True):
            if alias == canonical:
                continue
            m2 = _compile_skill_pattern(alias).search(text)
            if m2:
                m = m2
                break
    if not m:
        return None
    # return a small context window (a line/snippet) that is a real substring
    start = m.start()
    end = m.end()
    # expand to line boundaries
    line_start = text.rfind("\n", 0, start)
    line_start = 0 if line_start == -1 else line_start + 1
    line_end = text.find("\n", end)
    line_end = len(text) if line_end == -1 else line_end
    snippet = text[line_start:line_end].strip()
    # keep snippet reasonable but must remain a real substring
    if len(snippet) > 240:
        # shrink around the match while keeping real substring
        left = max(line_start, start - 80)
        right = min(line_end, end + 120)
        # adjust to not cut mid-word too badly
        snippet = text[left:right].strip()
    if snippet and snippet in text:
        return snippet
    # fallback to the exact match (always a substring)
    exact = text[m.start():m.end()]
    return exact if exact in text else None


def detect_years_of_experience(text: str) -> Tuple[Optional[float], Optional[str]]:
    """
    Detect years of experience from explicit statements or date ranges.
    Returns (years, evidence_snippet).
    """
    # explicit "X years of experience"
    patterns = [
        r"(\d{1,2})\+?\s*(?:\+\s*)?(?:years?|yrs?)(?:\s+of)?\s+(?:experience|exp)\b",
        r"(?:experience|exp)(?:\s+of)?\s*[:\-]?\s*(\d{1,2})\+?\s*(?:years?|yrs?)\b",
        r"(\d{1,2})\+?\s*(?:years?|yrs?)\b",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            years = float(m.group(1))
            if 0 <= years <= 50:
                # evidence is the containing line
                ls = text.rfind("\n", 0, m.start()); ls = 0 if ls == -1 else ls + 1
                le = text.find("\n", m.end()); le = len(text) if le == -1 else le
                snippet = text[ls:le].strip()
                return years, snippet if snippet in text else m.group(0)

    # date ranges like 2019 - 2023, 2020-present
    range_pat = re.compile(r"(20\d{2}|19\d{2})\s*(?:-|–|to)\s*(20\d{2}|19\d{2}|present|current|now)", re.IGNORECASE)
    ranges = []
    for m in range_pat.finditer(text):
        start = int(m.group(1))
        end_raw = m.group(2).lower()
        end = 2026 if end_raw in ("present", "current", "now") else int(end_raw)
        if 1980 <= start <= end <= 2035:
            ranges.append((start, end))
    if ranges:
        # merge overlapping ranges roughly
        ranges.sort()
        merged = []
        for s, e in ranges:
            if not merged or s > merged[-1][1]:
                merged.append([s, e])
            else:
                merged[-1][1] = max(merged[-1][1], e)
        total = sum(e - s for s, e in merged)
        # also consider if same year ranges count as <1 year; give at least 0
        total = max(float(total), 0.0)
        # evidence: first matched range line
        m = range_pat.search(text)
        if m:
            ls = text.rfind("\n", 0, m.start()); ls = 0 if ls == -1 else ls + 1
            le = text.find("\n", m.end()); le = len(text) if le == -1 else le
            snippet = text[ls:le].strip()
            return total, snippet if snippet in text else m.group(0)
        return total, None

    return None, None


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

    # map common degree keywords
    keywords = []
    if any(k in req for k in ["phd", "doctor"]):
        keywords = ["phd", "doctorate", "doctoral"]
    elif any(k in req for k in ["master", "msc", "m.sc", "mba", "m.s"]):
        keywords = ["master", "msc", "m.sc", "mba", "m.s", "master's"]
    elif any(k in req for k in ["bachelor", "bsc", "b.sc", "b.s", "licence", "undergraduate", "degree"]):
        keywords = ["bachelor", "bsc", "b.sc", "b.s", "licence", "license", "undergraduate", "degree", "university", "engineer"]
    else:
        # generic: look for words from requirement
        keywords = [w for w in re.split(r"[^a-zA-Z]+", req) if len(w) > 3]

    for kw in keywords:
        pat = re.compile(rf"(?<![A-Za-z]){re.escape(kw)}(?![A-Za-z])", re.IGNORECASE)
        m = pat.search(text)
        if m:
            ls = text.rfind("\n", 0, m.start()); ls = 0 if ls == -1 else ls + 1
            le = text.find("\n", m.end()); le = len(text) if le == -1 else le
            snippet = text[ls:le].strip()
            # if bachelor required and master/phd found => matched too
            return "matched", (snippet if snippet in text else m.group(0))

    # partial: mentions education but not the specific level
    edu_pat = re.compile(r"(?<![A-Za-z])(university|college|institute|degree|diploma|bachelor|master|phd)(?![A-Za-z])", re.IGNORECASE)
    m = edu_pat.search(text)
    if m:
        ls = text.rfind("\n", 0, m.start()); ls = 0 if ls == -1 else ls + 1
        le = text.find("\n", m.end()); le = len(text) if le == -1 else le
        snippet = text[ls:le].strip()
        return "partial", (snippet if snippet in text else m.group(0))

    return "unverified", None
