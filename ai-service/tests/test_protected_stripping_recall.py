"""Stripping recall set (approved 2026-12-15 point 2): ~50 formulations.

True positives must be stripped (FR/EN/AR, header / own line / in-sentence /
table / two-column positions). Professional phrases must survive untouched
(false positives = failure). Synthetic texts only — no real CVs.
"""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.matcher import strip_protected_attribute_mentions  # noqa: E402

# (text, fragment that must be gone, language)
STRIP_CASES = [
    # --- French ---
    ("Né le 12/03/1998", "12/03/1998", "fr"),
    ("Née le 12/03/1998", "12/03/1998", "fr"),
    ("Né(e) le 12/03/1998", "12/03/1998", "fr"),
    ("Date de naissance : 12/03/1998", "naissance", "fr"),
    ("Âge : 27 ans", "27 ans", "fr"),
    ("27 ans", "27 ans", "fr"),
    ("Jean Dupont, 27 ans", "27 ans", "fr"),
    ("Développeur, 27 ans, passionné de Python", "27 ans", "fr"),
    ("Nationalité marocaine", "marocaine", "fr"),
    ("Nationalité : Marocaine", "Marocaine", "fr"),
    ("Célibataire", "Célibataire", "fr"),
    ("Marié(e), 2 enfants", "Marié", "fr"),
    ("Sexe : M", "Sexe", "fr"),
    ("Photo", "Photo", "fr"),
    ("Permis B", "Permis B", "fr"),
    ("Profil | Python, SQL | Né le 12/03/1998 | Licence", "12/03/1998", "fr"),  # table row
    ("React | Photo", "Photo", "fr"),  # two-column-ish
    # --- English ---
    ("Born 12 March 1998", "12 March 1998", "en"),
    ("Born on 12 March 1998", "12 March 1998", "en"),
    ("Date of birth: 12/03/1998", "Date of birth", "en"),
    ("Age: 27", "Age: 27", "en"),
    ("27 years old", "27 years old", "en"),
    ("Moroccan citizen", "Moroccan citizen", "en"),
    ("Nationality: Moroccan", "Moroccan", "en"),
    ("Single", "Single", "en"),
    ("Married, 2 children", "Married", "en"),
    ("Gender: Male", "Gender", "en"),
    ("Photo", "Photo", "en"),
    ("Driving licence B", "Driving licence", "en"),
    ("Skills: Python | Born 12 March 1998 | SQL", "12 March 1998", "en"),  # table row
    # --- Arabic ---
    ("الجنسية: مغربية", "مغربية", "ar"),
    ("الجنسية مغربية", "مغربية", "ar"),
    ("تاريخ الازدياد: 12/03/1998", "12/03/1998", "ar"),
    ("الجنس: ذكر", "ذكر", "ar"),
    ("أعزب", "أعزب", "ar"),
    ("متزوج، طفلان", "متزوج", "ar"),
]

# Professional phrases that must survive byte-identical.
PRESERVE_CASES = [
    ("5 ans d'expérience en Python", "fr"),
    ("Plus de 10 ans d'expérience professionnelle", "fr"),
    ("Entreprise fondée il y a 20 ans, spécialisée Python", "fr"),
    ("une application single-page en React", "fr"),
    ("genre de projet : application mobile", "fr"),
    ("module de vérification de nationalité", "fr"),
    ("More than 10 years of experience in Python", "en"),
    ("company founded 20 years ago", "en"),
    ("single-page application with React", "en"),
    ("photo editing and Photoshop expert", "en"),
    ("nationality verification module", "en"),
    ("خبرة 5 سنوات في بايثون", "ar"),
    ("صورة المنتج النهائي", "ar"),
]


def _misses(cases):
    misses = []
    for text, marker in [(c[0], c[1]) for c in cases]:
        out, stripped = strip_protected_attribute_mentions(text)
        if not stripped or marker.lower() in out.lower():
            misses.append((text, out, stripped))
    return misses


def _false_positives(cases):
    fps = []
    for text, _lang in cases:
        out, stripped = strip_protected_attribute_mentions(text)
        if stripped or out != text:
            fps.append((text, out))
    return fps


def test_recall_fr():
    misses = _misses([c for c in STRIP_CASES if c[2] == "fr"])
    assert misses == [], f"FR misses={len(misses)}: {[m[0] for m in misses]}"


def test_recall_en():
    misses = _misses([c for c in STRIP_CASES if c[2] == "en"])
    assert misses == [], f"EN misses={len(misses)}: {[m[0] for m in misses]}"


def test_recall_ar():
    misses = _misses([c for c in STRIP_CASES if c[2] == "ar"])
    assert misses == [], f"AR misses={len(misses)}: {[m[0] for m in misses]}"


def test_no_false_positives():
    fps = _false_positives(PRESERVE_CASES)
    assert fps == [], f"FP={len(fps)}: {[f[0] for f in fps]}"
