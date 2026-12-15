"""Professional domain classification (deterministic, evidence-based).

A candidate may belong to several domains. Classification uses sectioned
evidence only (experience role titles and skills used in context, projects,
education mentions, certifications) — never keyword frequency over the raw
document alone, never the candidate's name or any personal fragment.

Strength vocabulary (display only, never scored):
  strong       — experience-section role evidence (title and/or used skills)
  moderate     — project evidence or education/certification evidence
  weak         — declared skills only
  insufficient — a single weak keyword hit, no sectioned evidence

The same skill can support several domains (Python in web/data/automation);
`skill_domain_contexts` reports only contexts backed by role/project use.
"""

from typing import Dict, List, Optional, Tuple

# domain -> (title phrases, taxonomy skills, responsibility/context keywords)
DOMAINS: Dict[str, Dict[str, List[str]]] = {
    "web_development": {
        "titles": ["web developer", "frontend", "front-end", "fullstack", "full-stack", "développeur web", "développeur frontend", "développeur fullstack"],
        "skills": ["javascript", "typescript", "react", "vue", "angular", "next.js", "svelte", "html", "css", "tailwind css", "sass"],
        "contexts": ["frontend", "backend", "rest api", "web application", "user interface", "interface utilisateur"],
    },
    "software_engineering": {
        "titles": ["software engineer", "software developer", "développeur logiciel", "ingénieur logiciel", "développeur"],
        "skills": ["python", "java", "c#", "c++", "go", "rust", "scala", "kotlin", "swift", "php", "ruby"],
        "contexts": ["software", "application", "backend", "api"],
    },
    "data_science": {
        "titles": ["data scientist", "data analyst", "data engineer", "scientifique de données", "analyste de données"],
        "skills": ["pandas", "numpy", "machine learning", "sql", "tableau", "power bi", "python"],
        "contexts": ["data", "dataset", "statistique", "analytics", "modélisation"],
    },
    "artificial_intelligence": {
        "titles": ["machine learning engineer", "ai engineer", "ingénieur intelligence artificielle", "data scientist"],
        "skills": ["machine learning", "nlp", "tensorflow", "pytorch", "python"],
        "contexts": ["intelligence artificielle", "artificial intelligence", "modèle", "llm", "apprentissage"],
    },
    "database_administration": {
        "titles": ["database administrator", "dba", "administrateur base de données", "administrateur de bases"],
        "skills": ["postgresql", "mysql", "sql", "mongodb", "redis", "sqlite"],
        "contexts": ["database", "base de données", "backup", "sauvegarde", "tuning", "permissions"],
    },
    "it_support": {
        "titles": ["it support", "support technician", "technicien support", "helpdesk", "support informatique"],
        "skills": ["linux", "windows", "git"],
        "contexts": ["support", "assistance", "helpdesk", "utilisateurs", "users", "ticket"],
    },
    "networking": {
        "titles": ["network engineer", "administrateur réseau", "ingénieur réseau", "network administrator"],
        "skills": ["linux", "docker", "kubernetes", "terraform"],
        "contexts": ["réseau", "network", "tcp/ip", "routing", "switch", "vpn"],
    },
    "cybersecurity": {
        "titles": ["security engineer", "analyste cybersécurité", "cybersecurity", "pentester", "sécurité informatique"],
        "skills": ["linux", "docker", "python"],
        "contexts": ["sécurité", "security", "vulnerability", "vulnérabilité", "audit de sécurité"],
    },
    "industrial_maintenance": {
        "titles": ["maintenance technician", "technicien de maintenance", "technicien maintenance industrielle", "mainteneur"],
        "skills": ["linux"],
        "contexts": ["maintenance", "industrielle", "équipement", "machine", "atelier", "diagnostic panne"],
    },
    "mechanical_engineering": {
        "titles": ["mechanical engineer", "ingénieur mécanicien", "mécanicien industriel"],
        "skills": [],
        "contexts": ["mécanique", "mechanical", "conception mécanique", "caO", "cao"],
    },
    "electrical_engineering": {
        "titles": ["electrical engineer", "ingénieur électricien", "électricien industriel"],
        "skills": [],
        "contexts": ["électrique", "electrical", "câblage", "tableau électrique", "schéma électrique"],
    },
    "industrial_automation": {
        "titles": ["automation engineer", "ingénieur automaticien", "automaticien", "technicien automation"],
        "skills": ["python", "linux"],
        "contexts": ["automatisme", "automation", "automate", "plc", "scada", "robotique"],
    },
    "electronics": {
        "titles": ["electronics engineer", "ingénieur électronique", "technicien électronique"],
        "skills": [],
        "contexts": ["électronique", "electronics", "circuit", "embarqué", "embedded"],
    },
    "production": {
        "titles": ["production operator", "opérateur de production", "conducteur de ligne", "production technician"],
        "skills": [],
        "contexts": ["production", "ligne de production", "manufacturing", "opérateur"],
    },
    "quality_assurance": {
        "titles": ["qa engineer", "quality assurance", "testeur", "chargé qualité", "quality technician"],
        "skills": ["jest", "pytest", "cypress", "playwright"],
        "contexts": ["qualité", "quality", "test", "testing", "audit qualité"],
    },
    "project_management": {
        "titles": ["project manager", "chef de projet", "project lead", "scrum master"],
        "skills": ["project management", "agile", "communication", "leadership"],
        "contexts": ["gestion de projet", "project management", "planning", "agile", "scrum"],
    },
    "computer_science_education": {
        "titles": ["enseignant", "formateur informatique", "professeur"],
        "skills": ["python", "java", "sql"],
        "contexts": ["enseignement", "formation", "cours", "enseignement supérieur"],
    },
}

_DOMAIN_LABELS = {
    "web_development": "Web Development",
    "software_engineering": "Software Engineering",
    "data_science": "Data Science",
    "artificial_intelligence": "Artificial Intelligence",
    "database_administration": "Database Administration",
    "it_support": "IT Support",
    "networking": "Networking",
    "cybersecurity": "Cybersecurity",
    "industrial_maintenance": "Industrial Maintenance",
    "mechanical_engineering": "Mechanical Engineering",
    "electrical_engineering": "Electrical Engineering",
    "industrial_automation": "Industrial Automation",
    "electronics": "Electronics",
    "production": "Production",
    "quality_assurance": "Quality Assurance",
    "project_management": "Project Management",
    "computer_science_education": "Computer Science Education",
}


def domain_label(key: str) -> str:
    return _DOMAIN_LABELS.get(key, key)


def _role_domains(title: str, skills_used: List[str], responsibilities: List[str]) -> Dict[str, int]:
    """Score domains for one role block (title hits weigh most)."""
    scores: Dict[str, int] = {}
    title_low = (title or "").lower()
    skills_low = {s.lower() for s in (skills_used or [])}
    blob = (" ".join(responsibilities or [])).lower()
    for key, spec in DOMAINS.items():
        score = 0
        if any(t in title_low for t in spec["titles"]):
            score += 3
        score += sum(1 for s in spec["skills"] if s in skills_low)
        score += 2 * sum(1 for c in spec["contexts"] if c in blob)
        if score:
            scores[key] = score
    return scores


def candidate_domains(
    roles: List[Dict],
    projects: List[Dict],
    certifications: List[Dict],
    education_text: str,
    all_skills_declared: List[str],
) -> List[Dict]:
    """Build evidence-based domain profiles. Display-only, never scored."""
    agg: Dict[str, Dict] = {}

    def _entry(key: str) -> Dict:
        return agg.setdefault(key, {"domain": domain_label(key), "domain_key": key,
                                    "strength": "insufficient", "evidence": [],
                                    "sources": [], "_score": 0})

    def _add(key: str, strength: str, evidence: str, source: str, score: int = 0):
        e = _entry(key)
        e["_score"] += score
        order = {"strong": 3, "moderate": 2, "weak": 1, "insufficient": 0}
        if order[strength] > order[e["strength"]]:
            e["strength"] = strength
        if evidence and evidence not in e["evidence"] and len(e["evidence"]) < 3:
            e["evidence"].append(evidence[:160])
        if source not in e["sources"]:
            e["sources"].append(source)

    for role in roles or []:
        for key, _score in _role_domains(str(role.get("title", "")),
                                         list(role.get("skills_used") or []),
                                         list(role.get("responsibilities") or [])).items():
            _add(key, "strong", str(role.get("evidence") or role.get("title") or ""), "experience", _score)
    for proj in projects or []:
        blob = ((proj.get("name") or "") + " " + (proj.get("evidence") or "")).lower()
        pskills = {s.lower() for s in (proj.get("skills_used") or [])}
        for key, spec in DOMAINS.items():
            hits = sum(1 for s in spec["skills"] if s in pskills)
            title_hit = any(t in blob for t in spec["titles"])
            if hits or title_hit:
                _add(key, "moderate", str(proj.get("evidence") or proj.get("name") or ""), "project",
                     2 * hits + (2 if title_hit else 0))
    edu_low = (education_text or "").lower()
    if edu_low:
        for key, spec in DOMAINS.items():
            title_hit = any(t in edu_low for t in spec["titles"])
            ctx_hit = any(c in edu_low for c in spec["contexts"] if len(c) > 4)
            if ctx_hit or title_hit:
                _add(key, "moderate", edu_low.strip().splitlines()[0][:160] if edu_low.strip() else "", "education",
                     3 if title_hit else 2)
    for cert in certifications or []:
        name = str(cert.get("name") or "").lower()
        for key, spec in DOMAINS.items():
            title_hit = any(t in name for t in spec["titles"])
            skill_hit = any(s in name for s in spec["skills"] if len(s) > 4)
            if title_hit or skill_hit:
                _add(key, "moderate", str(cert.get("evidence") or cert.get("name") or ""), "certification",
                     3 if title_hit else 2)
    declared = {s.lower() for s in (all_skills_declared or [])}
    for key, spec in DOMAINS.items():
        if key not in agg and any(s in declared for s in spec["skills"]):
            _add(key, "weak", "", "declared", 1)

    # Explicit strength thresholds (V2 correction): a single ambiguous
    # keyword (score < 6, or a lone context hit) can never yield STRONG.
    # STRONG requires corroborated accumulated evidence: score >= 5 from
    # experience sources, or >= 6 across at least two independent sources.
    for _e in agg.values():
        _sc = _e.get("_score", 0)
        _srcs = set(_e["sources"])
        if ("experience" in _srcs and _sc >= 5) or (len(_srcs) >= 2 and _sc >= 6):
            _e["strength"] = "strong"
        elif _sc >= 3 or (_srcs & {"project", "education", "certification"} and _sc >= 2):
            _e["strength"] = "moderate"
        elif _srcs:
            _e["strength"] = "weak"

    rank = {"strong": 0, "moderate": 1, "weak": 2, "insufficient": 3}
    out = [e for e in agg.values() if e["strength"] != "insufficient" or e["evidence"]]
    out.sort(key=lambda e: (rank.get(e["strength"], 9), -e.get("_score", 0), e["domain"]))
    for e in out:
        e.pop("_score", None)
    return out[:6]


def classify_job_domain(title: str, description: str, skills: List[str]) -> Optional[str]:
    """Best-supported domain for a job posting (display/alignment only)."""
    scores: Dict[str, int] = {}
    title_low = (title or "").lower()
    blob = ((description or "")).lower()
    skills_low = {str(s).lower() for s in (skills or [])}
    for key, spec in DOMAINS.items():
        score = 0
        if any(t in title_low for t in spec["titles"]):
            score += 4
        score += sum(1 for s in spec["skills"] if s in skills_low)
        score += 2 * sum(1 for c in spec["contexts"] if c in blob)
        if score:
            scores[key] = score
    if not scores:
        return None
    return max(scores.items(), key=lambda kv: kv[1])[0]


def skill_domain_contexts(skill: str, roles: List[Dict], projects: List[Dict]) -> List[str]:
    """Domains backed by *use* (role/project) of this skill — not declarations."""
    target = (skill or "").lower()
    found: List[str] = []
    for role in roles or []:
        used = {str(s).lower() for s in (role.get("skills_used") or [])}
        if target not in used:
            continue
        for key in _role_domains(str(role.get("title", "")), list(role.get("skills_used") or []),
                                 list(role.get("responsibilities") or [])):
            label = domain_label(key)
            if label not in found:
                found.append(label)
    blob_skills = {str(s).lower() for p in (projects or []) for s in (p.get("skills_used") or [])}
    if target in blob_skills:
        for proj in projects or []:
            pskills = {str(s).lower() for s in (proj.get("skills_used") or [])}
            if target not in pskills:
                continue
            blob = ((proj.get("name") or "") + " " + (proj.get("evidence") or "")).lower()
            for key, spec in DOMAINS.items():
                if any(t in blob for t in spec["titles"]) or \
                   sum(1 for s in spec["skills"] if s in pskills) >= 2:
                    label = domain_label(key)
                    if label not in found:
                        found.append(label)
    return found[:4]


def domain_alignment_text(candidate_domains_list: List[Dict], target_key: Optional[str]) -> str:
    """One deterministic alignment sentence (display only)."""
    if not candidate_domains_list:
        return "No professional domain could be established from the CV evidence."
    primary = candidate_domains_list[0]
    labels = [d.get("domain") for d in candidate_domains_list]
    if target_key:
        target_label = domain_label(target_key)
        if primary.get("domain_key") == target_key:
            return f"Primary domain ({primary.get('domain')}) aligns with the target domain ({target_label})."
        if target_label in labels:
            return (f"Target domain ({target_label}) is present in the candidate background "
                    f"but the strongest evidence is {primary.get('domain')}; "
                    f"the target domain is secondary.")
        return (f"Strongest candidate domain is {primary.get('domain')}; no direct evidence "
                f"of the target domain ({target_label}) was found in experience or projects.")
    joined = ", ".join(str(x) for x in labels[:3])
    return f"Candidate domains by evidence strength: {joined}."
