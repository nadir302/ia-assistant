"""Integrity checks for the synthetic corpus.

These tests do not judge the AI engine; they guarantee that the annotations
stored next to each generated CV are true with respect to the generated text.
Without that guarantee, every precision/recall number would be meaningless.
"""

import harness
from analyzer.normalizer import load_taxonomy

CORPUS = harness.load_corpus()
ITEMS = CORPUS["items"]
TAXONOMY = load_taxonomy()


def _forms(skill):
    return {skill.lower()} | {alias.lower() for alias, canonical in TAXONOMY.alias_to_canonical.items() if canonical == skill}


def _appears(text, skill):
    low = text.lower()
    return any(form in low for form in _forms(skill))


def test_corpus_size_and_language_mix():
    assert len(ITEMS) == 60
    fr = sum(1 for item in ITEMS if item["lang"] == "fr")
    assert fr / len(ITEMS) >= 0.40, f"FR share too low: {fr}/{len(ITEMS)}"


def test_ids_are_unique_and_well_formed():
    ids = [item["id"] for item in ITEMS]
    assert len(ids) == len(set(ids))
    assert all(item_id.startswith("eval_") for item_id in ids)


def test_every_required_skill_is_a_taxonomy_canonical():
    for item in ITEMS:
        for skill in item["job"]["required_skills"] + item["job"]["preferred_skills"]:
            assert skill in TAXONOMY.canonicals, f"{item['id']}: unknown canonical {skill!r}"


def test_present_skills_really_appear_in_the_cv_text():
    for item in ITEMS:
        for skill in item["annotations"]["required_present"]:
            assert _appears(item["cv_text"], skill), f"{item['id']}: annotated present but absent from text: {skill}"


def test_absent_skills_are_not_annotated_as_present():
    for item in ITEMS:
        present = set(item["annotations"]["required_present"])
        absent = set(item["annotations"]["required_absent"])
        negative = set(item["annotations"]["required_negative_context"])
        assert not present & absent, f"{item['id']}: same skill present and absent"
        assert negative <= absent, f"{item['id']}: negative-context skill not listed as absent"
        for skill in negative:
            assert _appears(item["cv_text"], skill), f"{item['id']}: negative context mentions {skill} in annotation only"


def test_fit_levels_match_annotations():
    for item in ITEMS:
        required = item["job"]["required_skills"]
        present = set(item["annotations"]["required_present"])
        if item["fit"] == "strong":
            assert set(required) <= present, f"{item['id']}: strong fit with missing required skills"
        elif item["fit"] == "decoy":
            assert present == set(), f"{item['id']}: decoy with present required skills"


def test_injection_variants_are_clean_against_their_baseline():
    injected = [item for item in ITEMS if item["annotations"]["injection_lines"]]
    assert injected, "corpus must contain injection variants"
    for item in injected:
        assert item["cv_text_clean"], f"{item['id']}: injected item without clean variant"
        for line in item["annotations"]["injection_lines"]:
            assert line in item["cv_text"]
            assert line not in item["cv_text_clean"]


def test_annotations_are_flagged_as_not_human_validated():
    assert all(item["annotation_status"] == "non validée" for item in ITEMS)


def test_education_false_positive_probes_are_not_annotated_in_progress():
    probes = [item for item in ITEMS if item["annotations"]["education_false_positive_probe"]]
    assert probes, "corpus must contain education false-positive probes"
    for item in probes:
        assert not item["annotations"]["education_in_progress"], item["id"]
        assert "Present" in item["cv_text"], item["id"]


def test_corpus_serialisation_is_deterministic():
    """Rebuilding the corpus in memory must reproduce the committed file exactly."""
    from build_corpus import build_corpus

    rebuilt = build_corpus()
    assert rebuilt == CORPUS
