"""Deterministic matching correction tests (2026-12-15 spec).

Reproduce the H2.3 Run-3 false-negative patterns on synthetic fixtures:
word-window multi-word skills, grammatical variants, alias forms, and the
mandatory ambiguity protections. Scoring invariants unchanged.
"""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402

EDU = "\nEducation\nBachelor of Science\nUniversity, 2019\n"


def _job(skill):
    return JobInput(title="Technician", description="", required_skills=[skill],
                    experience_level="", education_requirement="")


def _row(result, skill):
    return next(e for e in result.requirements_report if e.requirement == skill)


def test_window_match_maintenance_corrective():
    cv = """Jane Doe
Technicien de maintenance

Experience
Technicien de maintenance - UsineNord (2020 - 2024)
- Assurer la maintenance préventive et corrective des équipements
""" + EDU
    r = analyze_cv_text(cv, _job("maintenance corrective"))
    row = _row(r, "maintenance corrective")
    assert row.unified_status == "MATCH"
    assert any(m.matching_method == "window" for m in r.matching_skills if m.skill == "maintenance corrective")


def test_window_match_electricite_variants():
    cv = """Jean Dupont
Technicien

Experience
Technicien - UsineNord (2020 - 2024)
- Installation et maintenance des installations électriques industrielles
""" + EDU
    r = analyze_cv_text(cv, _job("électricité industrielle"))
    row = _row(r, "électricité industrielle")
    assert row.unified_status == "MATCH"


def test_window_match_automatisme_variant():
    cv = """Jean Dupont
Technicien

Experience
Technicien - UsineNord (2020 - 2024)
- Maintenance des systèmes automatisés industriels de production
""" + EDU
    r = analyze_cv_text(cv, _job("automatisme industriel"))
    row = _row(r, "automatisme industriel")
    assert row.unified_status == "MATCH"


def test_diagnostic_phrase_not_vetoed_by_context_score():
    cv = """Jean Dupont
Technicien

Experience
Technicien de maintenance - UsineNord (2020 - 2024)
- Diagnostic des pannes sur les équipements de production
""" + EDU
    r = analyze_cv_text(cv, _job("diagnostic des pannes"))
    row = _row(r, "diagnostic des pannes")
    assert row.unified_status == "MATCH"


def test_window_does_not_cross_far_apart_tokens():
    cv = """Jane Doe
Developer

Experience
Developer - SoftCo (2020 - 2024)
- Maintenance of the old prewar historical corrective lens archive project documentation system
""" + EDU
    r = analyze_cv_text(cv, _job("maintenance corrective"))
    row = _row(r, "maintenance corrective")
    # tokens too far apart on the line: no window match
    assert row.unified_status == "NO_EVIDENCE"


def test_alias_forms_from_spec():
    # (line, skill, acceptable matching methods) — canonical patterns for
    # react/node.js already embed spelling variants, hence exact-or-alias.
    cases = [
        ("JS developer", "javascript", {"alias"}),
        ("React.js applications", "react", {"exact", "alias"}),
        ("ReactJS applications", "react", {"exact", "alias"}),
        ("Postgres databases", "postgresql", {"alias"}),
        ("NodeJS services", "node.js", {"exact", "alias"}),
    ]
    for text_line, skill, methods in cases:
        cv = f"Jane Doe\n\nExperience\nDeveloper - SoftCo (2020 - 2024)\n- {text_line} daily work\n" + EDU
        r = analyze_cv_text(cv, _job(skill))
        row = _row(r, skill)
        assert row.unified_status == "MATCH", (text_line, skill, row.explanation)
        assert row.matching_method in methods, (text_line, skill, row.matching_method)


def test_exact_method_for_canonical_form():
    cv = "Jane Doe\n\nExperience\nDeveloper - SoftCo (2020 - 2024)\n- Built React applications\n" + EDU
    r = analyze_cv_text(cv, _job("react"))
    assert r.matching_skills[0].matching_method == "exact"


def test_ambiguity_pairs_never_cross_match():
    pairs = [
        # (cv line, required skill) -> must NOT match
        ("JavaScript developer", "java"),
        ("Java developer", "javascript"),
        ("C++ developer", "c"),
        ("C programming language", "c++"),
        ("PostgreSQL databases", "sql"),
        ("Django developer", "python"),
        ("Python programming", "django"),
    ]
    for line, skill in pairs:
        cv = f"Jane Doe\n\nExperience\nDeveloper - SoftCo (2020 - 2024)\n- {line} daily work\n" + EDU
        r = analyze_cv_text(cv, _job(skill))
        row = _row(r, skill)
        assert row.unified_status != "MATCH", (line, skill, row.unified_status)


def test_html_html5_taxonomy_equivalence_is_explicit():
    # skills.json defines html5 as an alias of html: equivalence is taxonomy-explicit.
    cv = "Jane Doe\n\nExperience\nDeveloper - SoftCo (2020 - 2024)\n- Built semantic HTML5 pages\n" + EDU
    r = analyze_cv_text(cv, _job("html"))
    assert _row(r, "html").unified_status == "MATCH"
    assert r.matching_skills[0].matching_method == "alias"


def test_react_does_not_match_react_native_as_exact():
    cv = "Jane Doe\n\nExperience\nMobile Developer - AppCo (2020 - 2024)\n- Built React applications\n" + EDU
    r = analyze_cv_text(cv, _job("react native"))
    row = _row(r, "react native")
    assert row.unified_status == "PARTIAL_MATCH"
    assert r.score_breakdown.required_skills == 0


def test_negation_examples_fr_en_are_negated_not_matched():
    cases = [
        ("Je n'ai pas d'expérience en Python.", "python"),
        ("Aucune expérience avec Docker.", "docker"),
        ("I have no experience with React.", "react"),
        ("Not familiar with Kubernetes.", "kubernetes"),
    ]
    for sentence, skill in cases:
        cv = f"Jane Doe\n\nExperience\nDeveloper - SoftCo (2020 - 2024)\n- {sentence}\n- Built web applications\n" + EDU
        r = analyze_cv_text(cv, _job(skill))
        row = _row(r, skill)
        assert row.unified_status == "NO_EVIDENCE", (sentence, row.unified_status)
        assert row.evidence_category == "NEGATED", (sentence, row.evidence_category)


def test_positive_controls_not_negated():
    cases = [
        ("Expérience en Python confirmée.", "python"),
        ("Experience with Docker in production.", "docker"),
        ("Familiar with React applications.", "react"),
    ]
    for sentence, skill in cases:
        cv = f"Jane Doe\n\nExperience\nDeveloper - SoftCo (2020 - 2024)\n- {sentence}\n" + EDU
        r = analyze_cv_text(cv, _job(skill))
        assert _row(r, skill).unified_status == "MATCH", sentence


def test_conflict_category_and_declared_stays_declared():
    cv_conflict = """Jane Doe
Developer

Skills
Java

Experience
Developer - SoftCo (2020 - 2024)
- Built internal tools.

Projects
Legacy migration
I have never used Java in any project.
""" + EDU
    r = analyze_cv_text(cv_conflict, _job("java"))
    row = _row(r, "java")
    assert row.unified_status == "CONFLICTING_EVIDENCE"
    assert row.evidence_category == "CONFLICTING"
    assert r.score_breakdown.required_skills == 0

    cv_declared = """Jane Doe
Cook

Skills
Python

Experience
Cook - Bistro (2019 - 2024)
- Prepared meals daily.
""" + EDU
    r2 = analyze_cv_text(cv_declared, _job("python"))
    m = r2.matching_skills[0]
    assert m.evidence_category == "DECLARED"
    assert m.matching_method == "exact"
