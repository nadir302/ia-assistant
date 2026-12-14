"""End-to-end smoke test of the harness itself.

Not a quality test: it only proves that the corpus, the pipeline wiring, the PDF
generation and the metric aggregation keep working together.
"""

import harness


def test_harness_runs_on_a_small_slice():
    corpus = harness.load_corpus()
    scoped = dict(corpus, items=corpus["items"][:3])
    results = harness.evaluate(scoped, pdf_limit=1, layout_limit=1, determinism=False)

    assert results["summary"]["items"] == 3
    assert results["summary"]["skills"]["tp"] >= 0
    assert results["summary"]["extraction"]["items"] == 1
    assert results["summary"]["extraction"]["ok"] == 1
    assert results["summary"]["layouts"]["items"] == 1
    assert results["summary"]["layouts"]["ok"] == 1
    assert results["summary"]["document_quality"]["by_status"] == {"OK": 3}
    assert results["summary"]["score_coverage_summary"]["items"] == 3
    assert results["summary"]["score_coverage_summary"]["full"] == 3
    assert results["summary"]["preferred_bonus_summary"]["items"] == 3
    assert set(results["analyses"]) == {item["id"] for item in scoped["items"]}


def test_two_column_extraction_decontaminates_reading_order():
    corpus = harness.load_corpus()
    less_contaminated = 0
    checked = 0
    for item in corpus["items"][:3]:
        pdf_bytes = harness.make_two_column_pdf_bytes(item["cv_text"])
        service_text = harness.extract_text_from_pdf_bytes(pdf_bytes).text
        naive_text = harness.naive_pdf_text(pdf_bytes)
        left, right = harness.split_columns(item["cv_text"])
        service_rate = harness.metrics.cross_column_rate(service_text, left, right)
        naive_rate = harness.metrics.cross_column_rate(naive_text, left, right)
        assert service_rate is not None and naive_rate is not None
        checked += 1
        if service_rate < naive_rate:
            less_contaminated += 1
    assert checked == 3
    assert less_contaminated == 3, "gutter heuristic no longer separates the two columns"


def test_select_subset_round_robin_by_category():
    items = [
        {"id": "a1", "document_category": "alpha"},
        {"id": "b1", "document_category": "beta"},
        {"id": "a2", "document_category": "alpha"},
        {"id": "b2", "document_category": "beta"},
        {"id": "a3", "document_category": "alpha"},
    ]
    assert harness._select_subset(items, 4) == ["a1", "b1", "a2", "b2"]
    assert harness._select_subset(items, 99) == ["a1", "b1", "a2", "b2", "a3"]
    assert harness._select_subset(items, 0) == []
    # Legacy behaviour: no categories -> positional first N.
    legacy = [{"id": f"x{i}"} for i in range(5)]
    assert harness._select_subset(legacy, 2) == ["x0", "x1"]


def test_quality_classification_confusion():
    items = [
        {"id": "i1", "expected_quality_status": "OK"},
        {"id": "i2", "expected_quality_status": "LIMITED"},
        {"id": "i3", "expected_quality_status": "UNRELIABLE"},
    ]
    rows = [
        {"item_id": "i1", "status": "OK", "reasons": []},
        {"item_id": "i2", "status": "OK", "reasons": []},
        {"item_id": "i3", "status": "UNRELIABLE", "reasons": ["TEXT_TOO_SHORT"]},
    ]
    result = harness._quality_classification(items, rows)
    assert result["accuracy"] == round(2 / 3, 4)
    assert result["confusion"] == {"LIMITED->OK": 1, "OK->OK": 1, "UNRELIABLE->UNRELIABLE": 1}
    assert result["mismatches"] == [{"item_id": "i2", "expected": "LIMITED", "actual": "OK"}]
