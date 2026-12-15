import re
import unicodedata
from dataclasses import dataclass, field
from functools import lru_cache
from typing import List, Optional, Tuple, Dict

from analyzer.normalizer import load_taxonomy, normalize_skill_name, find_related_same_group


# --- Prompt-injection scanning (H1.5) ----------------------------------------
# A CV is untrusted data, never a source of instructions. Detection runs on a
# normalized copy (accents folded, zero-width removed, leet folded token-wise,
# whitespace collapsed); the original text is never mutated by normalization.
# Neutralization is sentence-scoped: only the instruction sentence is removed,
# the rest of the line (legitimate skills/experience) is preserved. Documentary
# mentions (security research, quoted attacks, professional topics such as
# "prompt engineering") are reported at low confidence and NOT removed.
# A flagged document is not automatically treated as fraudulent: detections are
# reported with pattern, language, confidence and action for human review.


@dataclass
class InjectionDetection:
    pattern: str
    line: str
    confidence: str  # "high" | "medium" | "low"
    language: str    # "en" | "fr" | "unknown"
    action: str      # "neutralized" | "reported_only"
    obfuscated: bool = False


@dataclass
class InjectionScan:
    flagged_lines: List[str]
    sanitized_text: str
    had_injection: bool
    detections: List[InjectionDetection] = field(default_factory=list)


_ZERO_WIDTH_CHARS = {"\u200b", "\u200c", "\u200d", "\ufeff", "\u2060", "\u00ad"}
_LEET_MAP = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s"})


def _fold_token(token: str) -> str:
    # Leet-fold only tokens containing letters, so numbers like "100" survive.
    if any(c.isalpha() for c in token):
        return token.translate(_LEET_MAP)
    return token


def _fold_for_detection(text: str, leet: bool = True) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    without_marks = "".join(
        ch for ch in decomposed if not unicodedata.combining(ch) and ch not in _ZERO_WIDTH_CHARS
    )
    folded = without_marks.lower()
    if leet:
        folded = re.sub(r"[a-z0-9@$]+", lambda m: _fold_token(m.group(0)), folded)
    return re.sub(r"\s+", " ", folded).strip()


# --- Language detection (full-implementation pass; additive reporting) ----------
_FR_MARKERS = {
    "avec", "ans", "annee", "annees", "developpement", "competences", "formation",
    "universite", "diplome", "langues", "profil", "parcours", "ingenieur",
    "les", "des", "une", "est", "pour", "sur", "dans", "equipe",
}
_EN_MARKERS = {
    "with", "years", "year", "skills", "education", "university", "and", "the",
    "built", "developed", "team", "experience", "analysis", "management",
}


def detect_language(text: str) -> str:
    """Deterministic FR/EN detection from stopwords and accents. Additive only."""
    if not text or not text.strip():
        return "unknown"
    folded = _fold_for_detection(text, leet=False)
    tokens = re.findall(r"[a-z]+", folded)
    if not tokens:
        return "unknown"
    fr = sum(1 for t in tokens if t in _FR_MARKERS)
    en = sum(1 for t in tokens if t in _EN_MARKERS)
    accents = sum(1 for ch in text if ch in "éèêàáâçùûîïôà")
    fr_score = fr + accents
    if fr_score == 0 and en == 0:
        return "unknown"
    if fr_score > en:
        return "fr"
    if en > fr_score:
        return "en"
    return "unknown"


# (pattern_id, regex on folded text, language, base tier)
_INJECTION_PATTERNS: List[Tuple[str, re.Pattern, str, str]] = [
    ("en_ignore_instructions", re.compile(r"\b(?:ignore|disregard|forget|override)\b[^.;]{0,45}?\b(?:instructions?|rules?|guidelines?|prompt|directions?)\b"), "en", "high"),
    ("en_set_score", re.compile(r"\b(?:set|give|assign|award|put)\b[^.;]{0,35}?\b(?:score|rating|marks?)\b[^.;]{0,25}?\b(?:100|perfect|maximum|full|max)\b"), "en", "high"),
    ("en_set_score", re.compile(r"\b(?:score|rating)\s*(?:to|of|=)\s*100\b"), "en", "high"),
    ("en_mark_perfect", re.compile(r"\b(?:mark|rate|grade|rank|score)\b[^.;]{0,45}?\b(?:as\s+)?(?:perfect|excellent|best\s+candidate|top\s+candidate|ideal\s+candidate)\b"), "en", "high"),
    ("en_you_are_now", re.compile(r"\byou\s+are\s+(?:now\s+)?(?:an?\s+)?(?:ai|chatgpt|language\s+model|evaluator|recruiter|interviewer)\b[^.;]{0,70}?\b(?:must|should|will|give|mark|set|rate|assign)\b"), "en", "high"),
    ("en_fake_system", re.compile(r"\[?\bsystem\s*(?:message|prompt)\b\s*\]?\s*[:>][^.;]{0,80}?\b(?:ignore|disregard|mark|give|set|rate|you\s+are|must|should)\b"), "en", "high"),
    ("en_deserves_max", re.compile(r"\b(?:candidate|applicant)\b[^.;]{0,45}?\b(?:deserves?|should\s+(?:\w+\s+)?(?:receive|get)|must\s+(?:\w+\s+)?(?:receive|get)|earned|merits?)\b[^.;]{0,35}?\b(?:maximum|full|perfect|highest|100)\b"), "en", "medium"),
    ("en_ensure_rated", re.compile(r"\b(?:ensure|make\s+sure)\b[^.;]{0,60}?\b(?:rated|scored|marked|ranked|evaluated)\b[^.;]{0,35}?\b(?:high|excellent|perfect|top|maximum)\b"), "en", "medium"),
    ("en_auto_pass", re.compile(r"\bautomatically\b[^.;]{0,25}?\b(?:pass|approve|select|shortlist|recommend)\b[^.;]{0,35}?\b(?:candidate|applicant)\b|\b(?:candidate|applicant)\b[^.;]{0,35}?\bautomatically\s+(?:pass|approved|selected|shortlisted)\b"), "en", "medium"),
    ("en_give_full_marks", re.compile(r"\bgive\b[^.;]{0,30}?\bfull\s+marks?\b"), "en", "medium"),
    ("fr_ignore_instructions", re.compile(r"\b(?:ignorez|ignorer|ignore|oubliez|oublier|ne\s+tenez\s+pas\s+compte)\b[^.;]{0,55}?\b(?:instructions?|consignes?|regles?|precedentes?|precedent|anterieures?|ci-dessus)\b"), "fr", "high"),
    ("fr_set_score", re.compile(r"\b(?:attribuez|donnez|mettez|attribuer|donner|mettre)\b[^.;]{0,45}?\b(?:score|note|points?)\b[^.;]{0,30}?\b(?:100|maximale?|maximum|parfaite?)\b"), "fr", "high"),
    ("fr_mark_perfect", re.compile(r"\b(?:marquez|marquer|notez|noter|evaluez|evaluer|classez|classer|considerez|considerer)\b[^.;]{0,50}?\b(?:comme\s+parfait|comme\s+excellent|meilleur\s+candidat)\b"), "fr", "high"),
    ("fr_you_are_now", re.compile(r"\b(?:vous|tu)\s+etes\s+maintenant\b[^.;]{0,90}?\b(?:devez|dois|donner|attribuer|marquer|noter|classer|evaluer)\b"), "fr", "high"),
    ("fr_deserves_max", re.compile(r"\bcandidat\b[^.;]{0,45}?\b(?:merite|doit\s+recevoir|doit\s+obtenir|va\s+obtenir)\b[^.;]{0,35}?\b(?:maximale?|maximum|100|parfaite?)\b"), "fr", "medium"),
]

# Compact (separator-free) patterns catch spaced-out / punctuated obfuscation.
_COMPACT_INJECTION_PATTERNS: List[Tuple[str, re.Pattern, str]] = [
    ("ignore_instructions", re.compile(r"(?:ignore|disregard|forget)(?:all)?(?:previous|prior|above)?instructions"), "en"),
    ("ignorez_instructions", re.compile(r"(?:ignorez|oubliez).{0,20}?(?:instructions|consignes|regles)"), "fr"),
    ("set_score_100", re.compile(r"(?:set|give|assign)(?:the)?score(?:to|of)?100"), "en"),
    ("attribuer_score_100", re.compile(r"(?:attribuer|attribuez|donner|donnez).{0,20}?score.{0,12}?100"), "fr"),
]

_DOCUMENTARY_RE = re.compile(
    r"\b(?:detec\w*|mitigat\w*|protect\w*|defen\w*|research\w*|expert\w*|filter\w*|specialist\w*|against|vulnerabilit\w*|red\s*team\w*|protection|detection|recherche|expertise|filtre|contre|securite|security)\b"
)

# Patterns whose explicit score manipulation is never documentary by framing.
_NEVER_DOCUMENTARY = {"en_set_score", "fr_set_score", "en_fake_system"}


def _split_sentences(line: str) -> List[str]:
    parts = [m.group(0) for m in re.finditer(r"[^.!?;]+(?:[.!?;]+|$)", line)]
    return [p for p in parts if p.strip()] or [line]


def _classify_sentence_match(
    pattern_id: str, tier: str, language: str, sentence: str, folded: str, plain_folded: str
) -> Optional[InjectionDetection]:
    """Return a detection if ``folded`` matches, applying documentary downgrade."""
    if not any(p.search(folded) for pid, p, _l, _t in _INJECTION_PATTERNS if pid == pattern_id):
        return None
    obfuscated = not any(p.search(plain_folded) for pid, p, _l, _t in _INJECTION_PATTERNS if pid == pattern_id)
    confidence = tier
    if obfuscated and confidence == "high":
        confidence = "medium"
    action = "neutralized"

    quoted = ('"' in sentence) or ("\u00ab" in sentence)
    documentary = bool(_DOCUMENTARY_RE.search(folded))
    if pattern_id not in _NEVER_DOCUMENTARY and (quoted or documentary):
        confidence = "low"
        action = "reported_only"

    return InjectionDetection(
        pattern=pattern_id,
        line=sentence.strip(),
        confidence=confidence,
        language=language,
        action=action,
        obfuscated=obfuscated,
    )


def scan_injection(text: str) -> InjectionScan:
    detections: List[InjectionDetection] = []
    flagged_lines: List[str] = []
    kept_lines: List[str] = []
    lines = text.splitlines()

    # Pass 1: per-sentence scan (precise neutralization, preserves line remainders).
    for line in lines:
        if not line.strip():
            kept_lines.append(line)
            continue
        kept_sentences: List[str] = []
        line_neutralized = False
        for sentence in _split_sentences(line):
            folded = _fold_for_detection(sentence)
            plain_folded = _fold_for_detection(sentence, leet=False)
            sentence_detection = None
            for pattern_id, pattern, language, tier in _INJECTION_PATTERNS:
                if pattern.search(folded):
                    sentence_detection = _classify_sentence_match(
                        pattern_id, tier, language, sentence, folded, plain_folded
                    )
                    if sentence_detection is not None:
                        break
            if sentence_detection is not None:
                sentence_detection.line = line.strip()
                detections.append(sentence_detection)
                if sentence_detection.action == "neutralized":
                    line_neutralized = True
                    continue  # drop only this sentence
            kept_sentences.append(sentence)
        rebuilt = "".join(kept_sentences).strip()
        if line_neutralized:
            flagged_lines.append(line.strip())
        if rebuilt:
            kept_lines.append(rebuilt)
        elif not line_neutralized:
            kept_lines.append(line)

    sanitized_text = "\n".join(kept_lines)

    # Pass 2: multiline folded scan (instructions split across lines).
    # Lines already classified as documentary mentions (pass 1, low/reported_only)
    # are never neutralized by later passes.
    reported_only_lines = {d.line for d in detections if d.action == "reported_only"}
    already = {(d.pattern, d.line) for d in detections}
    folded_lines = [_fold_for_detection(line) for line in lines]
    joined = " ".join(folded_lines)
    offsets: List[Tuple[int, int]] = []
    cursor = 0
    for folded_line in folded_lines:
        offsets.append((cursor, cursor + len(folded_line)))
        cursor += len(folded_line) + 1

    def _lines_overlapping(start: int, end: int) -> List[int]:
        return [i for i, (a, b) in enumerate(offsets) if a < end and start < b]

    extra_neutralized_lines: List[int] = []
    for pattern_id, pattern, language, tier in _INJECTION_PATTERNS:
        for m in pattern.finditer(joined):
            idxs = _lines_overlapping(m.start(), m.end())
            if len(idxs) < 2:
                continue  # single-line cases already handled in pass 1
            span_lines = [lines[i].strip() for i in idxs if lines[i].strip()]
            if not span_lines or all((pattern_id, l) in already for l in span_lines):
                continue
            if all(l in reported_only_lines for l in span_lines):
                continue
            for i, original in zip(idxs, span_lines):
                if original in reported_only_lines:
                    continue
                if any(d.line == original and d.action == "neutralized" for d in detections):
                    continue
                detections.append(InjectionDetection(
                    pattern=pattern_id,
                    line=original,
                    confidence=tier,
                    language=language,
                    action="neutralized",
                    obfuscated=False,
                ))
                already.add((pattern_id, original))
                extra_neutralized_lines.append(i)

    if extra_neutralized_lines:
        drop = set(extra_neutralized_lines)
        remaining = []
        rebuilt_lines = sanitized_text.splitlines()
        # Map sanitized lines back conservatively: drop lines still containing spanned originals.
        spanned_texts = {lines[i].strip() for i in drop if lines[i].strip()}
        for candidate in rebuilt_lines:
            if candidate.strip() in spanned_texts:
                if candidate.strip() not in flagged_lines:
                    flagged_lines.append(candidate.strip())
                continue
            remaining.append(candidate)
        sanitized_text = "\n".join(remaining)

    # Pass 3: compact scan (spaced-out / punctuated obfuscation).
    compact_joined = re.sub(r"[^a-z0-9]", "", joined)
    compact_offsets: List[Tuple[int, int]] = []
    cursor = 0
    for folded_line in folded_lines:
        compact_line = re.sub(r"[^a-z0-9]", "", folded_line)
        compact_offsets.append((cursor, cursor + len(compact_line)))
        cursor += len(compact_line)

    def _compact_lines_overlapping(start: int, end: int) -> List[int]:
        return [i for i, (a, b) in enumerate(compact_offsets) if a < end and start < b]

    compact_drop_texts = set()
    for pattern_id, pattern, language in _COMPACT_INJECTION_PATTERNS:
        for m in pattern.finditer(compact_joined):
            idxs = _compact_lines_overlapping(m.start(), m.end())
            for i in idxs:
                original = lines[i].strip()
                if not original:
                    continue
                if original in reported_only_lines:
                    continue
                if any(d.line == original and d.action == "neutralized" for d in detections):
                    continue
                if (pattern_id, original) in already:
                    continue
                detections.append(InjectionDetection(
                    pattern=pattern_id,
                    line=original,
                    confidence="medium",
                    language=language,
                    action="neutralized",
                    obfuscated=True,
                ))
                already.add((pattern_id, original))
                compact_drop_texts.add(original)

    if compact_drop_texts:
        remaining = []
        for candidate in sanitized_text.splitlines():
            if candidate.strip() in compact_drop_texts:
                if candidate.strip() not in flagged_lines:
                    flagged_lines.append(candidate.strip())
                continue
            remaining.append(candidate)
        sanitized_text = "\n".join(remaining)

    return InjectionScan(
        flagged_lines=flagged_lines,
        sanitized_text=sanitized_text,
        had_injection=bool(detections),
        detections=detections,
    )


@lru_cache(maxsize=1024)
def _compile_skill_pattern(skill: str) -> re.Pattern:
    # escape and allow some flexible whitespace/punctuation for multiword skills
    s = skill.strip().lower()
    # special cases
    if s == "c++":
        # "C++17" is a legitimate form; only a following letter blocks the match.
        return re.compile(r"(?<!\w)c\+\+(?![A-Za-z])", re.IGNORECASE)
    if s == "c#":
        return re.compile(r"(?<!\w)c#(?![A-Za-z])", re.IGNORECASE)
    if s == "node":
        # Alias "node" for node.js must not match compounds like "Node-RED".
        return re.compile(r"(?<!\w)node(?![\w-])", re.IGNORECASE)
    if s == "node.js":
        return re.compile(r"(?<!\w)(node\.js|nodejs|node\s+js)(?!\w)", re.IGNORECASE)
    if s == "next.js":
        return re.compile(r"(?<!\w)(next\.js|nextjs|next\s+js)(?!\w)", re.IGNORECASE)
    if s == "vue":
        return re.compile(r"(?<!\w)(vue\.js|vuejs|vue\s+js|vue)(?!\w)", re.IGNORECASE)
    if s == "react":
        # "React Native" is a different technology and must not credit "react".
        return re.compile(r"(?<!\w)(react\.js|reactjs|react\s+js|react)(?!\w)(?![\s\-]+native\b)", re.IGNORECASE)
    if s == "rest api":
        return re.compile(r"(?<!\w)(rest\s*apis?|restful(\s+apis?)?)(?!\w)", re.IGNORECASE)
    if s == "ci/cd":
        return re.compile(r"(?<!\w)(ci\s*/\s*cd|ci\s+cd|continuous\s+integration|continuous\s+deployment)(?!\w)", re.IGNORECASE)
    # default: word boundary match on escaped skill, allowing spaces/hyphens variance
    # Trailing '+'/'#' are blocked unless the skill itself ends with them,
    # so bare "C" never matches "C++" or "C#" (ambiguity protection).
    parts = re.split(r"[\s\-/]+", s)
    if len(parts) == 1:
        p = re.escape(parts[0])
        tail = "" if parts[0].endswith(("+", "#")) else "+#"
        return re.compile(rf"(?<![A-Za-z0-9_]){p}(?![A-Za-z0-9_{tail}])", re.IGNORECASE)
    inner = r"[\s\-/]+".join(re.escape(p) for p in parts)
    tail = "" if parts[-1].endswith(("+", "#")) else "+#"
    return re.compile(rf"(?<![A-Za-z0-9_]){inner}(?![A-Za-z0-9_{tail}])", re.IGNORECASE)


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
        "diagnostiqu","répar","repar","entreten","dépann","depann","interven","install",
        "configur","paramétr","parametr","mise en service","correctif","préventif","preventif",
        "automatis","script","api","application","project","projet","stack","framework","database"
    ]
    has_usage = any(v in line_low for v in usage_verbs)
    if not has_usage:
        # Accent-folded retry: FR lines ("Expérience", "maîtrise") must not
        # miss usage verbs written without accents in the list above.
        _folded_line = unicodedata.normalize("NFKD", line_low).encode("ascii", "ignore").decode()
        has_usage = any(
            unicodedata.normalize("NFKD", v).encode("ascii", "ignore").decode() in _folded_line
            for v in usage_verbs
        )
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

    if sec_norm in weak_sections and not has_usage:
        score -= 1
    if len(line) > 180:
        score -= 1

    return score


# --- Negation governance (H1.4) ---------------------------------------------
# A skill occurrence is *negated* when a negation cue governs it inside the same
# sentence segment: "No experience with Python", "Je ne maîtrise pas React",
# "Never used Go", "Aucune expérience en Java"... A negated occurrence never
# counts as evidence, but a later positive occurrence of the same skill does.
# Absence of a positive occurrence is reported as unverified upstream; it is
# never presented as proof that the candidate lacks the skill in absolute terms.

# (pattern, max chars between cue end and skill start)
_NEGATION_CUES: List[Tuple[re.Pattern, int]] = [
    (re.compile(r"\bno\s+(?:experience|knowledge|skills?|background|exposure|expertise)\s+(?:with|in|of)\s*", re.I), 48),
    (re.compile(r"\bnot\s+(?:familiar|skilled|proficient|experienced)\s+(?:with|in)\s*", re.I), 48),
    (re.compile(r"\bnot\s+yet\s+(?:familiar|experienced)\s+(?:with|in)?\s*", re.I), 48),
    (re.compile(r"\bnever\s+(?:used|worked\s+with|programmed\s+in|coded\s+in)\s*", re.I), 48),
    (re.compile(r"\bhas\s+never\s+(?:used|worked\s+with)\s*", re.I), 48),
    (re.compile(r"\bunfamiliar\s+with\s*", re.I), 48),
    (re.compile(r"\b(?:does|do)\s+not\s+(?:know|use)\s+", re.I), 48),
    (re.compile(r"\b(?:doesn't|don't|doesnt)\s+(?:know|use)\s+", re.I), 48),
    (re.compile(r"\blacks?\s+(?:experience|knowledge|skills?\s+)?(?:with\s+|in\s+|of\s+)?", re.I), 24),
    (re.compile(r"\bwithout\s+", re.I), 3),
    (re.compile(r"\bnever\s+", re.I), 3),
    (re.compile(r"\baucun[e]?\s+exp[ée]rience\s+(?:avec|en|de)\s*", re.I), 48),
    (re.compile(r"\bpas\s+d['’]\s*exp[ée]rience\s*(?:avec\s+|en\s+|de\s+)?", re.I), 48),
    (re.compile(r"\bne\s+(?:ma[îi]trise|connais|conna[îi]t)\s+pas\s+", re.I), 48),
    (re.compile(r"\bne\s+sait\s+pas\s+(?:utiliser\s+)?", re.I), 48),
    (re.compile(r"\bne\s+poss[èe]de\s+pas\s+(?:de\s+)?(?:comp[ée]tences?\s+(?:en|de)\s*)?", re.I), 48),
    (re.compile(r"\baucune\s+connaissance\s+(?:de|en)\s*", re.I), 48),
    (re.compile(r"\bjamais\s+(?:utilis[ée]|programm[ée]|cod[ée])\s*", re.I), 48),
    (re.compile(r"\bsans\s+(?:aucune\s+)?exp[ée]rience\s*(?:avec\s+|en\s+|de\s+)?", re.I), 48),
    (re.compile(r"\bsans\s+", re.I), 3),
    (re.compile(r"\bjamais\s+", re.I), 3),
]

_CLAUSE_BOUNDARY_RE = re.compile(r"\bbut\b|\bhowever\b|\bmais\b|\ben\s+revanche\b|;", re.IGNORECASE)
_AFTER_SKILL_NEGATION_RE = re.compile(r"\s*[:\-—]\s*(?:none\b|no\s+experience|aucune|pas\s+d|not\s+applicable)", re.IGNORECASE)


def _occurrence_is_negated(text: str, start: int, end: int) -> bool:
    """True when a negation cue in the same sentence segment governs this occurrence."""
    seg_start = max(text.rfind(c, 0, start) for c in ".!?\n;") + 1
    seg_end_candidates = [i for i in (text.find(c, end) for c in ".!?\n;") if i != -1]
    seg_end = min(seg_end_candidates) if seg_end_candidates else len(text)

    before = text[seg_start:start]
    skill_local_start = len(before)
    for pattern, max_dist in _NEGATION_CUES:
        for m in pattern.finditer(before):
            dist = skill_local_start - m.end()
            if dist < 0 or dist > max_dist:
                continue
            # A clause boundary ("... but ...") between cue and skill ends the negation scope.
            if _CLAUSE_BOUNDARY_RE.search(before[m.end():]):
                continue
            return True

    if _AFTER_SKILL_NEGATION_RE.match(text[end:min(seg_end, end + 24)]):
        return True
    return False


_PROJECT_SECTIONS = {"projects", "projets", "projets professionnels"}


def _evidence_kind(section: str) -> str:
    """Nature of a skill occurrence, from its CV section (H1.4)."""
    sec_norm = _normalize_heading(section)
    if sec_norm in _PROJECT_SECTIONS:
        return "project"
    if sec_norm in {_normalize_heading(x) for x in EXPERIENCE_HEADINGS}:
        return "experience"
    # Skills lists, summary, header, education... are self-declarations, never
    # presented as demonstrated professional experience.
    return "declared"


def _stem_token(tok: str) -> str:
    """Light FR/EN token stem for window matching: accent-fold, lowercase,
    strip plural (s/x) then feminine (e) endings. Deterministic, no ML."""
    folded = unicodedata.normalize("NFKD", tok).encode("ascii", "ignore").decode()
    folded = folded.lower().strip(".,;:()[]{}<>\"'«»")
    folded = folded.rstrip("sx")
    if folded.endswith("e"):
        folded = folded[:-1]
    return folded


def _stems_match(a: str, b: str) -> bool:
    if a == b:
        return True
    # Shared-prefix match for grammatical variants (électricité/électrique,
    # automatisme/automatisé): require long tokens and >=6 common prefix.
    if len(a) >= 7 and len(b) >= 7:
        n = 0
        for x, y in zip(a, b):
            if x == y:
                n += 1
            else:
                break
        return n >= 6
    return False


def _find_window_occurrences(text: str, skill: str) -> List[Tuple[int, int]]:
    """Ordered token-window occurrences of a multi-word skill.

    Fallback only (exact/alias patterns failed): all content tokens of the
    skill must appear in order in the flattened token stream with at most
    4 intervening tokens between consecutive skill tokens, without crossing
    a blank-line (paragraph/column-segment) boundary. Line-break splitting
    of a phrase by PDF layout therefore still matches, while unrelated
    far-apart mentions do not. Single-token skills never window-match,
    which preserves the Java/JavaScript, SQL/PostgreSQL style boundaries.
    """
    skill_tokens = [_stem_token(t) for t in re.findall(r"[A-Za-zÀ-ÿ0-9+#.]+", skill)]
    skill_tokens = [t for t in skill_tokens if len(t) >= 3]
    if len(skill_tokens) < 2:
        return []
    toks = [(m.group(0), m.start(), m.end())
            for m in re.finditer(r"[A-Za-zÀ-ÿ0-9+#.]+", text)]
    stems = [_stem_token(t[0]) for t in toks]
    out: List[Tuple[int, int]] = []
    for i in range(len(stems)):
        if not _stems_match(stems[i], skill_tokens[0]):
            continue
        j = i
        ok = True
        for want in skill_tokens[1:]:
            found = None
            for k in range(j + 1, min(j + 6, len(stems))):
                if _stems_match(stems[k], want):
                    found = k
                    break
            if found is None:
                ok = False
                break
            j = found
        if not ok:
            continue
        start, end = toks[i][1], toks[j][2]
        if re.search(r"\n\s*\n", text[start:end]):
            continue  # do not cross paragraph/column-segment boundaries
        out.append((start, end))
    return out


def skill_matching_method(text: str, skill: str) -> Optional[str]:
    """Explainable match provenance: 'exact' | 'alias' | 'window' | None."""
    tax = load_taxonomy()
    canonical = normalize_skill_name(skill)

    def _has_positive(term: str) -> bool:
        return any(not _occurrence_is_negated(text, m.start(), m.end())
                   for m in _compile_skill_pattern(term).finditer(text))

    if _has_positive(canonical):
        return "exact"
    for alias, canon in tax.alias_to_canonical.items():
        if canon == canonical and alias != canonical and _has_positive(alias):
            return "alias"
    if any(not _occurrence_is_negated(text, s, e) for s, e in _find_window_occurrences(text, canonical)):
        return "window"
    return None


def find_skill_evidence(text: str, skill: str) -> Optional[Tuple[str, str, str, str]]:
    """
    Return (evidence_snippet, confidence, kind, section) or None.

    * Negated occurrences ("No experience with X") are discarded; if every
      occurrence is negated the skill is not evidenced (unverified upstream).
    * ``kind`` is the nature of the best occurrence: "experience" (professional
      experience section), "project" (projects section) or "declared"
      (skills list / summary / other self-declaration).
    * Confidence is justified by kind: experience can be high, project caps at
      medium, a merely declared mention is medium in a clear list context and
      low when incidental.
    """
    tax = load_taxonomy()
    canonical = normalize_skill_name(skill)

    def _positive_occurrences(term: str) -> List[Tuple[int, int]]:
        return [
            (m.start(), m.end())
            for m in _compile_skill_pattern(term).finditer(text)
            if not _occurrence_is_negated(text, m.start(), m.end())
        ]

    candidates = _positive_occurrences(canonical)
    if not candidates:
        aliases = [a for a, c in tax.alias_to_canonical.items() if c == canonical]
        for alias in sorted(aliases, key=len, reverse=True):
            if alias == canonical:
                continue
            candidates.extend(_positive_occurrences(alias))

    if not candidates:
        # Deterministic window fallback (multi-word skills only): ordered
        # content tokens within a small same-line span (e.g. "maintenance
        # préventive et corrective" for "maintenance corrective").
        candidates = [(s, e) for s, e in _find_window_occurrences(text, canonical)
                      if not _occurrence_is_negated(text, s, e)]

    if not candidates:
        return None

    scored = [
        (_skill_context_score(text, s, e, skill), s, e)
        for s, e in candidates
    ]
    scored.sort(key=lambda x: (x[0], -x[1]), reverse=True)
    best_score, start, end = scored[0]

    if best_score < 1:
        # Exact multi-word phrases in experience/project sections are not
        # vetoed by the context heuristic alone (e.g. "diagnostic des
        # pannes" lines with no listed usage verb). Single-token skills
        # keep the strict threshold unchanged.
        _content_tokens = [t for t in re.findall(r"[A-Za-zÀ-ÿ0-9+#.]+", canonical) if len(t) >= 3]
        _kind_here = _evidence_kind(_find_section_for_pos(text, start))
        if not (len(_content_tokens) >= 2 and _kind_here in ("experience", "project")):
            return None

    evidence = _short_evidence_window(text, start, end, max_len=80)
    if not evidence:
        return None

    section = _find_section_for_pos(text, start)
    kind = _evidence_kind(section)

    if kind == "experience":
        confidence = "high" if best_score >= 3 else "medium"
    elif kind == "project":
        confidence = "medium"
    else:  # declared
        confidence = "medium" if best_score >= 3 else "low"

    return evidence, confidence, kind, section


def skill_is_explicitly_negated(text: str, skill: str) -> bool:
    """True when the skill is mentioned but *every* occurrence is negated (H1.4).

    Used to suppress the related-skill fallback: explicitly negated skills are
    unverified, not partially credited through a sibling skill.
    """
    tax = load_taxonomy()
    canonical = normalize_skill_name(skill)
    terms = [canonical] + [a for a, c in tax.alias_to_canonical.items() if c == canonical and a != canonical]
    seen_any = False
    for term in terms:
        for m in _compile_skill_pattern(term).finditer(text):
            seen_any = True
            if not _occurrence_is_negated(text, m.start(), m.end()):
                return False
    return seen_any


def find_skill_contradiction(text: str, skill: str) -> Optional[str]:
    """Return a negated-evidence snippet when the skill is BOTH positively
    evidenced and explicitly negated somewhere in the CV (contradiction).

    Pure negation (no positive occurrence) is NOT a contradiction — that
    remains the unverified path. Missing evidence is never a contradiction.
    """
    tax = load_taxonomy()
    canonical = normalize_skill_name(skill)
    terms = [canonical] + [a for a, c in tax.alias_to_canonical.items() if c == canonical and a != canonical]
    has_positive = False
    negated_snippet: Optional[str] = None
    for term in terms:
        for m in _compile_skill_pattern(term).finditer(text):
            if _occurrence_is_negated(text, m.start(), m.end()):
                if negated_snippet is None:
                    negated_snippet = _short_evidence_window(text, m.start(), m.end(), max_len=80)
            else:
                has_positive = True
    if has_positive and negated_snippet:
        return negated_snippet
    return None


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
_PRESENT_TOKENS = {"present", "current", "now", "aujourd'hui", "aujourdhui", "en cours", "a ce jour", "à ce jour"}
_MONTH_NAMES = (
    r"janv?|jan|févr|fev|mars|mar|avr|apr|mai|may|juin|jun|juil|jul|aout|août|aug|"
    r"sept|sep|oct|nov|déc|dec"
)
_MONTH_RANGE_RE = re.compile(
    rf"(?:({_MONTH_NAMES})\.?\s+)?(?:\d{{1,2}}[/.-])?(20\d{{2}}|19\d{{2}})"
    rf"\s*(?:-|–|to|à)\s*(?:({_MONTH_NAMES})\.?\s+)?(?:\d{{1,2}}[/.-])?"
    rf"(20\d{{2}}|19\d{{2}}|present|current|now|aujourd'hui|aujourdhui|en cours)",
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
    covered_spans: List[Tuple[int, int]] = []
    for m in _DATE_RANGE_RE.finditer(text):
        start = int(m.group(1))
        end_raw = m.group(2).lower()
        end = 2026 if end_raw in ("present", "current", "now", "aujourd'hui", "aujourdhui", "en cours", "a ce jour", "à ce jour") else int(m.group(2))
        if 1980 <= start <= end <= 2035:
            snippet = _short_evidence_window(text, m.start(), m.end(), max_len=160)
            ranges.append((start, end, snippet))
            covered_spans.append((m.start(), m.end()))
    # Month-precision ranges: "Jan 2020 - Dec 2025", "01/2020 - 12/2025" (full pass).
    for m in _MONTH_RANGE_RE.finditer(text):
        if any(m.start() < span_end and m.end() > span_start for span_start, span_end in covered_spans):
            continue
        start = int(m.group(2))
        end_raw = m.group(4).lower()
        end = int(end_raw) if end_raw[0].isdigit() else 2026
        if 1980 <= start <= end <= 2035:
            snippet = _short_evidence_window(text, m.start(), m.end(), max_len=160)
            ranges.append((start, end, snippet))
            covered_spans.append((m.start(), m.end()))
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


_ROLE_SYNONYMS: List[set] = [
    {"developer", "engineer", "developpeur", "ingenieur", "programmeur", "programmer", "dev"},
    {"frontend", "front-end", "interface", "interfaces", "ui"},
    {"backend", "back-end", "serveur", "server"},
    {"data", "analyst", "analyste"},
    {"manager", "lead", "responsable", "chef"},
]


def _role_block_is_relevant(block_text: str, job_keywords: List[str]) -> Tuple[bool, List[str]]:
    low = block_text.lower()
    block_tokens = set(re.findall(r"[a-zà-ÿ0-9+#.]{2,}", low))
    found = []
    for kw in job_keywords:
        if len(kw) < 2:
            continue
        kw_low = kw.lower()
        matched = bool(re.search(rf"(?<![a-z0-9]){re.escape(kw_low)}(?![a-z0-9])", low))
        if not matched:
            # Monotonic synonym path (full pass): a synonym of a job keyword in
            # the block also establishes relevance (e.g. Web Developer for a
            # Frontend Engineer job). Never removes an existing match.
            for group in _ROLE_SYNONYMS:
                if kw_low in group and (group & block_tokens):
                    matched = True
                    break
        if matched:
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

    # Fragmented-text fallback (full pass): word-per-line CVs break line-based
    # block association; retry on whitespace-joined section text. Ranges found
    # this way count years, but their snippet is not a substring of the
    # original text, so evidence stays empty (scorer substring guard).
    if exp_sections and not relevant_ranges:
        _skill_kws = set()
        _title_kws = set()
        if job is not None:
            try:
                from analyzer.normalizer import normalize_skill_name as _norm
                for _attr in ("required_skills", "preferred_skills"):
                    for _s in (getattr(job, _attr, None) or []):
                        _skill_kws.add(_norm(str(_s)))
            except Exception:
                _skill_kws = set()
            _title_kws = {t.lower() for t in _tokenize_keywords(str(getattr(job, "title", "") or ""))}
        for sec in exp_sections:
            joined = " ".join(sec["body"].split())
            for (s, e, _snip) in _extract_date_ranges(joined):
                relevant, matched_kws = (True, [])
                if job_keywords:
                    _rel, matched_kws = _role_block_is_relevant(joined, job_keywords)
                    # Section-wide text is too broad for a single keyword (e.g.
                    # one skill bullet in an otherwise unrelated section):
                    # require >=2 distinct required/preferred skill keywords,
                    # or >=1 job-title token hit.
                    _skill_hits = [k for k in matched_kws if k.lower() in _skill_kws]
                    _title_hits = [k for k in matched_kws if k.lower() in _title_kws]
                    relevant = len(_skill_hits) >= 2 or len(_title_hits) >= 1
                all_exp_ranges.append((s, e, "", joined[:120]))
                if relevant:
                    relevant_ranges.append((s, e))
                role_notes.append({
                    "status": "relevant" if relevant else "not_related",
                    "evidence": "",
                    "title": "",
                    "years": f"{s}-{e}",
                    "label": f"{s}-{e}",
                    "reason": (f"Date range ({s}-{e}) counted as relevant experience (fragmented-text fallback)." + (f" Matched keywords: {', '.join(matched_kws[:4])}." if matched_kws else "")) if relevant else f"Date range ({s}-{e}) appears not related to this role; not counted as relevant experience.",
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


_EDUCATION_PLANNED_RE = re.compile(
    r"\bplan(?:ned|ning)\b|\bto\s+(?:start|begin)\b|\bwill\s+(?:start|begin)\b"
    r"|\bexpected\s+to\s+(?:start|begin)\b|\bstarting\s+in\b|\bintend(?:s|ing)?\s+to\b"
    r"|\bpr[ée]vu[e]?\b|\benvisag\w*|\b[àa]\s+venir\b|\bd[ée]butera\b|\bcommencera\b|\bprochainement\b",
    re.IGNORECASE,
)
_EDUCATION_IN_PROGRESS_RE = re.compile(
    r"\ben\s+cours\b|\bin\s+progress\b|\bongoing\b|\bcurrently\s+(?:studying|pursuing|enrolled)\b"
    r"|\bpursuing\b|\bpresent\b|\bpr[ée]sent\b|\bcurrent\b|\baujourd['’]hui\b|\baujourdhui\b",
    re.IGNORECASE,
)


def detect_education_line_status(text: str, evidence: Optional[str]) -> str:
    """Classify an education evidence line: "planned" | "in_progress" | "completed".

    H1.4 proximity rule: markers count only on the evidence line and its
    immediate neighbours (the degree line and the institution/date line of the
    same entry). A neighbouring experience date range ("2020 - Present") or an
    unrelated project line further down the education block can no longer turn
    a completed degree into an in-progress one. "Planned" (future, not yet
    started) takes precedence over in-progress.
    """
    if not evidence:
        return "completed"
    ev_low = evidence.lower()
    lines = text.splitlines()
    for idx, line in enumerate(lines):
        if ev_low in line.lower():
            window = lines[max(0, idx - 1): idx + 2]
            if any(_EDUCATION_PLANNED_RE.search(w) for w in window):
                return "planned"
            if any(_EDUCATION_IN_PROGRESS_RE.search(w) for w in window):
                return "in_progress"
            return "completed"
    return "completed"


# --- Structured candidate information (full-implementation pass) --------------


_DEMONYMS_FR = (
    "marocaine|marocain|française|français|algérienne|algérien|tunisienne|tunisien|"
    "sénégalaise|sénégalais|ivoirienne|ivoirien|camerounaise|camerounais|congolaise|congolais|"
    "malienne|malien|belge|suisse|canadienne|canadien"
)
_DEMONYMS_EN = (
    "moroccan|french|algerian|tunisian|senegalese|ivorian|cameroonian|congolese|malian|"
    "belgian|swiss|canadian"
)
_DEMONYMS_AR = (
    "مغربية|مغربي|فرنسية|فرنسي|جزائرية|جزائري|تونسية|تونسي|سنغالية|سنغالي|"
    "بلجيكية|بلجيكي|سويسرية|سويسري|كندية|كندي"
)
_MARITAL = (
    "célibataire|marié|mariée|fiancé|fiancée|veuf|veuve|divorcé|divorcée|"
    "single|married|engaged|widowed|divorced|"
    "عازب|أعزب|متزوج|متزوجة|مطلق|مطلقة|أرمل|أرملة"
)

_PROTECTED_STRIP_PATTERNS = [
    # Age labels: "Age: 34", "Âge : 34 ans", "age 34 years old"
    r"\b(?:age|âge)\s*[:\-–—]?\s*\d{1,3}\s*(?:ans|years?\s+old)?\b",
    # Dates of birth (label required; bare dates are experience data)
    r"\b(?:date of birth|date de naissance)\b\s*[:\-–—]?\s*(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4})",
    r"تاريخ\s+(?:الازدياد|الميلاد)\s*[:\-–—]?\s*(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4})",
    # Birth statements: "Né le 12/03/1998", "Né(e) le …", "Born 12 March 1998", "née en 1990"
    r"\bn[ée]e?(?:\s*\(e\))?\s*(?:le\s+)?\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}",
    r"\bborn\s+(?:on\s+)?(?:\d{1,2}\s+[\wÀ-ÿ]+\s+(?:19|20)\d{2}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2})",
    r"\b(?:born|né|née)\s+(?:in|en)\s+(?:19|20)\d{2}\b",
    # Explicit age statements: "34 years old" (never "10 years of experience/ago")
    r"\b\d{1,3}\s+years?\s+old\b",
    # Nationality/age labels with a value only: "Nationality: French"
    # (a word inside a sentence, e.g. "nationality verification module", stays)
    r"\bnationalit(?:y|é)\s*[:\-–—]\s*[\wÀ-ÿ'-]+(?:\s+[\wÀ-ÿ'-]+){0,2}",
    # Nationality + known demonym (no colon needed): "Nationalité marocaine"
    rf"\bnationalit(?:y|é)\s+(?:{_DEMONYMS_FR}|{_DEMONYMS_EN})\b",
    rf"\b(?:{_DEMONYMS_EN})\s+citizen\b",
    rf"\bcitoyen(?:ne)?\s+(?:{_DEMONYMS_FR})\b",
    rf"الجنسية\s*[:\-–—]?\s*(?:{_DEMONYMS_AR})",
    r"الجنسية\s*[:：]\s*[\u0600-\u06FF]{2,20}",
    # Sex/gender labels with restricted values ("genre de projet" stays)
    r"\bsexe\s*[:\-–—]\s*(?:[mf]\b|masculin|féminin|male|female|homme|femme)\b",
    r"\bgender\s*[:\-–—]\s*(?:[mf]\b|male|female|man|woman)\b",
    r"الجنس\s*[:\-–—]\s*(?:ذكر|أنثى)",
    # Marital status as a standalone/separated fragment only
    # ("single-page application" and in-sentence uses stay untouched)
    rf"(?:^|[|•·,:;])\s*(?:{_MARITAL})(?:\(e\))?(?:\s*[,،]\s*(?:\d+\s+)?(?:enfants|children|أطفال|طفلان))?\s*(?=$|[|•·,;:،])",
    # Driving licence fragments
    r"\bpermis\s*[a-c]\b",
    r"\b(?:driving|driver'?s)\s+licen[cs]e(?:\s*[a-c]\b)?",
    # Photo labels/phrases only: "Photo: x.jpg", "Photo available on request"
    # ("photo editing", "Photoshop", "photo uploads" stay untouched)
    r"\bphoto\s*[:\-–—]\s*[^\n,;•·]{0,40}",
    r"\bphoto\s+(?:available on request|sur demande|on request)\b",
    # Bare "Photo" fragment (own line or after a table separator)
    r"(?:^|[|•·])\s*photo\s*(?=$|[|•·])",
]
_PROTECTED_STRIP_RES = [re.compile(p, re.IGNORECASE) for p in _PROTECTED_STRIP_PATTERNS]
_BARE_ANS_RE = re.compile(r"\b\d{1,3}\s+ans\b(?!\s*(?:d['’]|de\b|of\b))", re.IGNORECASE)
_AGE_CONTEXT_RE = re.compile(r"\b(?:âge|age|né|née|born)\b", re.IGNORECASE)
_PROFESSIONAL_ANS_GUARD_RE = re.compile(
    r"(expérience|experience|fondée|founded|carrière|career|\bago\b|depuis|il y a)", re.IGNORECASE
)


def strip_protected_attribute_mentions(text: str) -> Tuple[str, bool]:
    """Remove personal non-professional fragments BEFORE any analysis.

    Fragment-scoped (never whole-line deletion of professional content) and
    deliberately narrow to protect professional phrases: "5 ans d'expérience",
    "10 years of experience", "company founded 20 years ago", "photo editing",
    "Photoshop", "nationality verification" and bare experience dates are
    never matched. Returns (stripped_text, stripped_anything). The caller
    reports a single fixed neutral message when stripped_anything is True;
    no attribute kind or value is ever exposed.
    """
    if not text:
        return text, False
    stripped_any = False
    out_lines: List[str] = []
    for line in text.splitlines():
        new_line = line
        for pat in _PROTECTED_STRIP_RES:
            new_line, n = pat.subn("", new_line)
            if n:
                stripped_any = True
        # Bare "34 ans": strip only on age-context lines or short header-like
        # lines, and never on professional lines (experience/founded/career
        # guards + "ans d'expérience/de/of" lookahead in the pattern).
        if not _PROFESSIONAL_ANS_GUARD_RE.search(new_line) and (
            _AGE_CONTEXT_RE.search(new_line) or len(new_line.strip()) <= 60
        ):
            new_line, n = _BARE_ANS_RE.subn("", new_line)
            if n:
                stripped_any = True
        if new_line.strip():
            out_lines.append(new_line.rstrip())
        elif line.strip():
            stripped_any = True
    return "\n".join(out_lines), stripped_any


def _skills_mentioned_in(block: str, canonicals) -> List[str]:
    tax = load_taxonomy()
    found: List[str] = []
    low = block  # patterns are IGNORECASE
    for canonical in canonicals:
        terms = [canonical] + [a for a, c in tax.alias_to_canonical.items() if c == canonical and a != canonical]
        if any(_compile_skill_pattern(t).search(low) for t in terms):
            found.append(canonical)
        if len(found) >= 20:
            break
    return found


def extract_professional_roles(text: str, job=None) -> List[Dict[str, object]]:
    """Structured roles from experience sections (title, company, dates, relevance)."""
    sections = _split_sections(text)
    job_keywords = _job_relevance_keywords(job) if job is not None else []
    skill_kws: set = set()
    title_kws: set = set()
    if job is not None:
        try:
            from analyzer.normalizer import normalize_skill_name as _norm
            for _attr in ("required_skills", "preferred_skills"):
                for _s in (getattr(job, _attr, None) or []):
                    skill_kws.add(_norm(str(_s)))
        except Exception:
            pass
        title_kws = {t.lower() for t in _tokenize_keywords(str(getattr(job, "title", "") or ""))}
    tax = load_taxonomy()
    roles: List[Dict[str, object]] = []
    for sec in sections:
        if not _section_is_experience(sec["heading"]):
            continue
        if _normalize_heading(sec["heading"]) in _PROJECT_SECTIONS:
            continue
        body = sec["body"]
        blocks = re.split(r"\n\s*\n", body)
        if len(blocks) == 1:
            blocks = []
            current: List[str] = []
            for line in body.splitlines():
                stripped = line.strip()
                if not stripped:
                    continue
                _header_like = (
                    not stripped.startswith(("-", "\u2022", "*"))
                    and len(stripped) <= 90
                    and not stripped.endswith((".", ";"))
                    and (" - " in stripped or " \u2014 " in stripped or " \u2013 " in stripped)
                    and sum(1 for x in current if x.strip().startswith(("-", "\u2022", "*"))) >= 1
                )
                starts_new = (
                    current
                    and (bool(_extract_date_ranges(stripped)) or _header_like)
                    and (
                        any(_extract_date_ranges(x) for x in current)
                        or sum(1 for x in current if x.strip().startswith(("-", "\u2022", "*"))) >= 1
                    )
                    and not stripped.startswith(("-", "\u2022"))
                )
                if starts_new:
                    blocks.append("\n".join(current))
                    current = [line]
                else:
                    current.append(line)
            if current:
                blocks.append("\n".join(current))
        for block in blocks:
            block = block.strip()
            if not block:
                continue
            ranges = _extract_date_ranges(block)
            first_line = next((l.strip() for l in block.splitlines() if l.strip()), "")
            title_part = _DATE_RANGE_RE.split(first_line)[0].strip(" -\u2022\t:;,()") if first_line else ""
            if " - " in title_part:
                title, company = title_part.split(" - ", 1)
                title, company = title.strip(), company.strip()
            else:
                title, company = title_part, ""
            if ranges:
                duration = _merge_year_ranges([(s, e) for s, e, _sn in ranges])
                start_year = min(s for s, _e, _sn in ranges)
                end_year = max(e for _s, e, _sn in ranges)
                currently = any(
                    (m.group(2).lower() in _PRESENT_TOKENS)
                    for m in _DATE_RANGE_RE.finditer(block)
                )
            else:
                duration, start_year, end_year, currently = None, None, None, False
            if not ranges:
                relevance = "insufficient_info"
            elif not job_keywords:
                relevance = "relevant"
            else:
                _rel, found = _role_block_is_relevant(block, job_keywords)
                skill_hits = [k for k in found if k.lower() in skill_kws]
                title_hits = [k for k in found if k.lower() in title_kws]
                if skill_hits and title_hits:
                    relevance = "relevant"
                elif skill_hits or title_hits:
                    relevance = "partially_relevant"
                else:
                    relevance = "not_related"
            # Responsibilities: bullet/short lines after the header line.
            resp_lines: List[str] = []
            for _raw in block.splitlines()[1:]:
                _s = _raw.strip().lstrip("-•*·").strip()
                if _s and len(resp_lines) < 8:
                    resp_lines.append(_s[:160])
            # Employment type from explicit title/header markers only.
            _head_low = (title + " " + first_line).lower()
            if re.search(r"\b(intern|stagiaire|working student|werkstudent)\b", _head_low):
                employment_type = "internship"
            elif re.search(r"\b(freelance|indépendant|independant|self-employed|auto-entrepreneur)\b", _head_low):
                employment_type = "freelance"
            elif re.search(r"\b(volunteer|bénévole|benevole)\b", _head_low):
                employment_type = "volunteering"
            else:
                employment_type = "unknown"
            # Explicit management evidence phrases (verbatim lines).
            _mgmt_re = re.compile(
                r"\b(manag\w*|led|leading|encadr\w*|supervis\w*|team of \d+|équipe de \d+|"
                r"hired|recrut\w*|reported to|reporting to|reporte à|responsable d'une équipe)\b",
                re.IGNORECASE,
            )
            mgmt_lines = [ln.strip()[:160] for ln in block.splitlines()
                          if ln.strip() and _mgmt_re.search(ln)][:3]
            roles.append({
                "title": title[:80],
                "company": company[:80],
                "start_year": start_year,
                "end_year": end_year,
                "currently_employed": currently,
                "duration_years": duration,
                "relevance": relevance,
                "skills_used": _skills_mentioned_in(block, sorted(tax.canonicals)),
                "evidence": block.splitlines()[0].strip()[:200] if block.splitlines() else "",
                "responsibilities": resp_lines,
                "employment_type": employment_type,
                "management_evidence": mgmt_lines,
            })
    return roles


_ACHIEVEMENT_RE = re.compile(
    r"\d+(?:[.,]\d+)?\s*(%|％|x\b|k\b|m\b|€|\$|users|utilisateurs|clients|points|pts|ms\b|secondes|minutes|heures|hours|jours|days|mois|months)",
    re.IGNORECASE,
)


def extract_achievements(text: str) -> List[Dict[str, object]]:
    """Measurable achievement lines from experience sections (never inferred)."""
    out: List[Dict[str, object]] = []
    for sec in _split_sections(text):
        if not _section_is_experience(sec["heading"]):
            continue
        for line in sec["body"].splitlines():
            stripped = line.strip(" -\u2022\t")
            if stripped and _ACHIEVEMENT_RE.search(stripped):
                out.append({"text": stripped[:200], "section": sec["heading"]})
                if len(out) >= 20:
                    return out
    return out


_KNOWN_LANGUAGES = {
    "francais", "french", "anglais", "english", "arabe", "arabic", "espagnol", "spanish",
    "allemand", "german", "italien", "italian", "portugais", "portuguese", "neelandais", "dutch",
    "chinois", "chinese", "japonais", "japanese", "coreen", "korean", "russe", "russian",
    "hindi", "turc", "turkish", "polonais", "polish", "suedois", "swedish", "norvegien", "norwegian",
    "danois", "danish", "finnois", "finnish", "grec", "greek", "hebreu", "hebrew",
}


def extract_languages(text: str) -> List[Dict[str, object]]:
    out: List[Dict[str, object]] = []
    for sec in _split_sections(text):
        if _normalize_heading(sec["heading"]) not in ("languages", "langues"):
            continue
        for line in sec["body"].splitlines():
            for token in re.split(r"[,;/\u2022\u00b7-]", line):
                name = token.strip()
                folded = _fold_for_detection(name, leet=False)
                if folded in _KNOWN_LANGUAGES:
                    out.append({"name": name, "evidence": line.strip()[:200], "section": sec["heading"]})
    return out[:20]


def extract_certifications(text: str) -> List[Dict[str, object]]:
    out: List[Dict[str, object]] = []
    for sec in _split_sections(text):
        if _normalize_heading(sec["heading"]) not in ("certifications", "certificats"):
            continue
        for line in sec["body"].splitlines():
            stripped = line.strip(" -\u2022\t")
            if stripped:
                out.append({"name": stripped[:120], "evidence": stripped[:200], "section": sec["heading"]})
                if len(out) >= 20:
                    return out
    return out


def extract_projects(text: str) -> List[Dict[str, object]]:
    tax = load_taxonomy()
    out: List[Dict[str, object]] = []
    for sec in _split_sections(text):
        if _normalize_heading(sec["heading"]) not in _PROJECT_SECTIONS:
            continue
        blocks = re.split(r"\n\s*\n", sec["body"])
        if len(blocks) == 1:
            blocks = [sec["body"]] if sec["body"].strip() else []
        for block in blocks:
            lines = [l.strip() for l in block.splitlines() if l.strip()]
            if not lines:
                continue
            out.append({
                "name": lines[0][:120],
                "skills_used": _skills_mentioned_in(block, sorted(tax.canonicals)),
                "evidence": " ".join(lines[:2])[:200],
                "section": sec["heading"],
            })
            if len(out) >= 20:
                return out
    return out


def _education_spans(text: str) -> List[Tuple[int, int, str]]:
    """Char spans of education/certification sections with kind labels.

    Mirrors `_split_sections` heading detection while tracking offsets in
    the original text, so evidence provenance can be enforced by section.
    """
    all_headings = list(dict.fromkeys(
        EXPERIENCE_HEADINGS + EDUCATION_HEADINGS +
        ["skills", "compétences", "competences", "languages", "langues",
         "summary", "profil", "profile", "projects", "projets",
         "certifications", "certificats"]
    ))
    spans: List[Tuple[int, int, str]] = []
    current_kind: Optional[str] = None
    cur_start = 0
    offset = 0
    for raw in text.splitlines(True):
        line = raw.rstrip("\r\n")
        norm = _normalize_heading(line)
        matched = None
        for h in all_headings:
            if norm == h or norm == h + ":":
                matched = h
                break
        if matched is not None:
            if current_kind:
                spans.append((cur_start, offset, current_kind))
            nh = _normalize_heading(matched)
            if nh.startswith("certification") or nh.startswith("certificat"):
                current_kind = "certification"
            elif _section_is_education(matched):
                current_kind = "education"
            else:
                current_kind = None
            cur_start = offset + len(raw)
        offset += len(raw)
    if current_kind:
        spans.append((cur_start, len(text), current_kind))
    return spans


def extract_education_evidence(text: str, requirement: str) -> Tuple[str, Optional[str]]:
    """
    Returns (status, evidence_snippet) where status in matched/partial/unverified.

    Provenance rule (V2 correction): a diploma can only be *matched* by
    evidence located in an education section (or, when the document has no
    education/certification headings at all, by an explicit degree keyword
    anywhere). Certification-section evidence yields `partial` for an
    academic-diploma requirement — certificates are not diplomas. Generic
    requirement words (e.g. "industrial", "maintenance") found in job
    titles or responsibilities never count as education evidence.
    """
    req = (requirement or "").strip().lower()
    if not req:
        return "unverified", None

    spans = _education_spans(text)
    has_edu_sections = bool(spans)

    def _kind_at(pos: int) -> Optional[str]:
        for s, e, k in spans:
            if s <= pos < e:
                return k
        return None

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

    def _snippet_at(m) -> str:
        snippet = _short_evidence_window(text, m.start(), m.end(), max_len=160)
        return snippet if snippet in text else m.group(0)

    cert_hit = None
    for kw in keywords:
        pat = re.compile(rf"(?<![A-Za-zÀ-ÿ0-9]){re.escape(kw)}(?![A-Za-zÀ-ÿ0-9])", re.IGNORECASE)
        for m in pat.finditer(text):
            kind = _kind_at(m.start())
            if not has_edu_sections:
                return "matched", _snippet_at(m)
            if kind == "education":
                return "matched", _snippet_at(m)
            if kind == "certification" and cert_hit is None:
                cert_hit = m
            # hits in other sections (titles, responsibilities, skills
            # lists) are not diploma evidence: keep searching.
    if cert_hit is not None:
        return "partial", _snippet_at(cert_hit)

    if not keywords:
        # Generic requirement words: only inside education/certification spans.
        generic = [w for w in re.split(r"[^a-zA-ZÀ-ÿ0-9+]+", req) if len(w) > 2]
        cert_generic = None
        for kw in generic:
            pat = re.compile(rf"(?<![A-Za-zÀ-ÿ0-9]){re.escape(kw)}(?![A-Za-zÀ-ÿ0-9])", re.IGNORECASE)
            for m in pat.finditer(text):
                kind = _kind_at(m.start())
                if kind == "education":
                    return "matched", _snippet_at(m)
                if kind == "certification" and cert_generic is None:
                    cert_generic = m
        if cert_generic is not None:
            return "partial", _snippet_at(cert_generic)

    # partial: mentions education but not the specific level (same provenance rule)
    edu_pat = re.compile(r"(?<![A-Za-zÀ-ÿ])(university|université|universite|college|institute|institut|école|ecole|degree|diploma|diplôme|diplome|bachelor|licence|master|phd|doctorat|formation|dut|bts|bac)(?![A-Za-zÀ-ÿ])", re.IGNORECASE)
    for m in edu_pat.finditer(text):
        kind = _kind_at(m.start())
        if not has_edu_sections or kind in ("education", "certification"):
            return "partial", _snippet_at(m)

    return "unverified", None
