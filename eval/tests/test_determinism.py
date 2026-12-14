"""Determinism and frozen-baseline checks.

The AI engine is rule-based, so the same input must always produce exactly the
same JSON. These tests fail loudly if a change (ours or a dependency update)
starts producing different output without an explicit re-baseline.
"""

import json

import harness
from metrics import determinism_metrics

CORPUS = harness.load_corpus()
ITEMS = CORPUS["items"]


def test_repeated_analysis_is_identical():
    for item in ITEMS[:5]:
        first = harness.analyze(item["cv_text"], item["job"])
        second = harness.analyze(item["cv_text"], item["job"])
        assert determinism_metrics(first, second)["identical"], f"{item['id']}: non-deterministic output"


def test_golden_outputs_still_match():
    if not (harness.GOLDEN_DIR / "manifest.json").exists():
        import pytest

        pytest.skip("golden outputs not frozen yet")
    problems = harness.check_golden(CORPUS)
    assert problems == [], "\n".join(problems)


def test_golden_manifest_matches_current_corpus():
    manifest_path = harness.GOLDEN_DIR / "manifest.json"
    if not manifest_path.exists():
        import pytest

        pytest.skip("golden outputs not frozen yet")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest["corpus_sha256"] == harness.corpus_sha256()
    assert manifest["analysis_version"] == harness.ai_config.ANALYSIS_VERSION
    assert len(manifest["item_ids"]) == harness.GOLDEN_ITEM_COUNT
