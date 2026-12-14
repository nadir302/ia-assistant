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
