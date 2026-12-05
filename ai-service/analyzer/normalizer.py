import json
import os
import re
from dataclasses import dataclass
from typing import Dict, List, Optional, Set, Tuple

DATA_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "skills.json")


@dataclass
class SkillTaxonomy:
    alias_to_canonical: Dict[str, str]
    canonicals: Set[str]
    canonical_to_group: Dict[str, str]
    groups: Dict[str, Set[str]]


_taxonomy: Optional[SkillTaxonomy] = None


def load_taxonomy() -> SkillTaxonomy:
    global _taxonomy
    if _taxonomy is not None:
        return _taxonomy
    with open(DATA_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    alias_to_canonical: Dict[str, str] = {}
    canonicals: Set[str] = set()
    for item in data.get("skills", []):
        canonical = item["canonical"].strip().lower()
        canonicals.add(canonical)
        alias_to_canonical[canonical] = canonical
        for alias in item.get("aliases", []):
            alias_to_canonical[alias.strip().lower()] = canonical

    groups: Dict[str, Set[str]] = {}
    canonical_to_group: Dict[str, str] = {}
    for g in data.get("related_groups", []):
        name = g["name"]
        members = {m.strip().lower() for m in g.get("members", [])}
        groups[name] = members
        for m in members:
            # first group wins (fine for our small taxonomy)
            canonical_to_group.setdefault(m, name)

    _taxonomy = SkillTaxonomy(
        alias_to_canonical=alias_to_canonical,
        canonicals=canonicals,
        canonical_to_group=canonical_to_group,
        groups=groups,
    )
    return _taxonomy


def normalize_skill_name(name: str) -> str:
    tax = load_taxonomy()
    key = name.strip().lower()
    key = re.sub(r"\s+", " ", key)
    return tax.alias_to_canonical.get(key, key)


def find_related_same_group(a: str, b: str) -> bool:
    tax = load_taxonomy()
    ga = tax.canonical_to_group.get(a)
    gb = tax.canonical_to_group.get(b)
    return bool(ga and gb and ga == gb and a != b)


def canonical_display(name: str) -> str:
    # Preserve a nice display form; canonical is lowercase.
    return normalize_skill_name(name)
