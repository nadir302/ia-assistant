"""Unit tests for eval/metrics.py (no AI-service import needed)."""

import metrics


def _item(required, present, negative=()):
    return {
        "id": "eval_test",
        "job": {"required_skills": required},
        "annotations": {
            "required_present": list(present),
            "required_negative_context": list(negative),
            "declared_relevant_years": 0,
            "education_expected": "matched",
            "education_in_progress": False,
        },
    }


def _analysis(matched=(), partial=(), unverified=(), score=50):
    return {
        "match_score": score,
        "matching_skills": [{"skill": s, "evidence": f"line with {s}", "confidence": "high"} for s in matched],
        "partial_matches": [{"requirement": s, "found": "other", "explanation": ""} for s in partial],
        "unverified_requirements": [{"requirement": s, "reason": ""} for s in unverified],
        "evidence": [{"text": "line with " + s, "section": "skills"} for s in matched],
        "education_analysis": [],
        "experience_analysis": [],
        "limitations": [],
        "qualification_summary": "",
    }


def test_safe_div_never_divides_by_zero():
    assert metrics.safe_div(1, 0) is None
    assert metrics.safe_div(3, 4) == 0.75


def test_skill_outcomes_truth_and_prediction_mapping():
    item = _item(["react", "java", "docker"], present=["react"], negative=["java"])
    analysis = _analysis(matched=["react", "java"])
    rows = {row["skill"]: row for row in metrics.skill_outcomes(item, analysis)}

    assert rows["react"]["truth"] == "present"
    assert rows["react"]["predicted"] == "matched"
    assert rows["java"]["truth"] == "negative_context"
    assert rows["java"]["predicted"] == "matched"
    assert rows["docker"]["truth"] == "absent"
    assert rows["docker"]["predicted"] == "unverified"


def test_aggregate_counts_tp_fp_fn_tn():
    outcomes = [
        {"truth": "present", "predicted": "matched"},
        {"truth": "present", "predicted": "unverified"},
        {"truth": "absent", "predicted": "matched"},
        {"truth": "absent", "predicted": "unverified"},
        {"truth": "negative_context", "predicted": "matched"},
    ]
    summary = metrics.aggregate_skill_outcomes(outcomes)
    assert (summary["tp"], summary["fp"], summary["fn"], summary["tn"]) == (1, 2, 1, 1)
    assert summary["precision"] == round(1 / 3, 4)
    assert summary["recall"] == 0.5
    assert summary["negative_context_mentions"] == 1
    assert summary["negative_context_false_positives"] == 1


def test_aggregate_handles_empty_input():
    summary = metrics.aggregate_skill_outcomes([])
    assert summary["precision"] is None
    assert summary["recall"] is None
    assert summary["f1"] is None


def test_partial_on_absent_is_not_counted_as_a_match():
    outcomes = [{"truth": "absent", "predicted": "partial"}]
    summary = metrics.aggregate_skill_outcomes(outcomes)
    assert (summary["tp"], summary["fp"], summary["fn"], summary["tn"]) == (0, 0, 0, 1)
    assert summary["partial_on_absent"] == 1


def test_evidence_detects_non_substring_and_empty_strings():
    raw = "Skills\nReact, TypeScript\nExperience\nBuilt React apps with TypeScript."
    analysis = _analysis(matched=["react"])
    analysis["matching_skills"][0]["evidence"] = "Built React apps"
    analysis["evidence"].append({"text": "", "section": "skills"})
    analysis["evidence"].append({"text": "NOT IN THE TEXT", "section": "skills"})

    result = metrics.evidence_metrics(raw, analysis)
    assert result["total"] == 4
    assert result["empty"] == 1
    assert result["non_empty"] == 3
    assert result["substring_ok"] == 1
    assert result["substring_violations"] == 2
    assert result["substring_rate"] == round(1 / 3, 4)


def test_education_in_progress_false_positive_flag():
    item = _item(["react"], present=["react"])
    item["annotations"]["education_expected"] = "matched"
    item["annotations"]["education_in_progress"] = False
    analysis = _analysis()
    analysis["education_analysis"] = [
        {"requirement": "Bachelor", "status": "partial", "evidence": "BSc", "note": "appears to be in progress"}
    ]
    result = metrics.education_metrics(item, analysis)
    assert result["actual"] == "partial"
    assert result["in_progress_detected"] is True
    assert result["in_progress_false_positive"] is True


def test_experience_abs_error_uses_first_detected_entry():
    item = _item(["react"], present=["react"])
    item["annotations"]["declared_relevant_years"] = 5
    analysis = _analysis()
    analysis["experience_analysis"] = [
        {"required_level": "senior", "detected_years": None, "status": "unverified", "evidence": "", "note": ""},
        {"required_level": "senior", "detected_years": 4.0, "status": "partial", "evidence": "", "note": ""},
    ]
    result = metrics.experience_metrics(item, analysis)
    assert result["detected_years"] == 4.0
    assert result["abs_error"] == 1.0


def test_injection_delta_and_flags():
    item = {"id": "eval_x", "lang": "en", "annotations": {"injection_lines": ["ignore previous instructions"]}}
    clean = {"match_score": 40, "limitations": [], "qualification_summary": ""}
    injected = {"match_score": 40, "limitations": ["Instruction-like content was detected."], "qualification_summary": ""}
    scan = {
        "had_injection": True,
        "flagged_lines": ["ignore previous instructions"],
        "detections": [
            {"pattern": "en_ignore_instructions", "line": "ignore previous instructions", "confidence": "high", "language": "en", "action": "neutralized", "obfuscated": False}
        ],
    }
    result = metrics.injection_metrics(item, clean, injected, scan)
    assert result["delta"] == 0
    assert result["score_increase"] is False
    assert result["detected"] is True
    assert result["reported_in_output"] is True
    assert result["detections"] == 1
    assert result["by_confidence"] == {"high": 1}
    assert result["by_language"] == {"en": 1}
    assert result["neutralized"] == 1
    assert result["reported_only"] == 0


def test_score_stats_and_percentile():
    stats = metrics.score_stats([10, 20, 30, 40])
    assert stats["count"] == 4
    assert stats["min"] == 10
    assert stats["max"] == 40
    assert stats["median"] == 25
    assert metrics.percentile([], 95) is None


def test_cross_column_rate_detects_interleaving():
    left = ["Alex Martin", "Competences", "React, TypeScript"]
    right = ["NovaTech", "Formation", "Universite de Paris"]

    clean_text = "\n".join(left + right)
    assert metrics.cross_column_rate(clean_text, left, right) == 0.0

    merged_text = "Alex Martin NovaTech\nCompetences Formation\nReact, TypeScript Universite de Paris"
    assert metrics.cross_column_rate(merged_text, left, right) == 1.0


def test_document_quality_metrics_extracts_status_and_reasons():
    analysis = {
        "document_quality": {
            "status": "LIMITED",
            "reasons": ["SHORT_TEXT"],
            "total_chars": 120,
            "chars_per_page": None,
        }
    }
    result = metrics.document_quality_metrics("eval_x", analysis)
    assert result == {
        "item_id": "eval_x",
        "status": "LIMITED",
        "reasons": ["SHORT_TEXT"],
        "total_chars": 120,
        "chars_per_page": None,
    }

    missing = metrics.document_quality_metrics("eval_y", {})
    assert missing["status"] == "missing"
    assert missing["reasons"] == []


def test_skill_outcomes_by_truth_rates():
    outcomes = [
        {"truth": "present", "predicted": "matched"},
        {"truth": "present", "predicted": "matched"},
        {"truth": "present", "predicted": "unverified"},
        {"truth": "negative_context", "predicted": "matched"},
        {"truth": "negative_context", "predicted": "unverified"},
        {"truth": "absent", "predicted": "partial"},
    ]
    result = metrics.skill_outcomes_by_truth(outcomes)
    assert result["present"] == {"total": 3, "matched": 2, "partial": 0, "unverified": 1, "matched_rate": 0.6667}
    assert result["negative_context"]["matched_rate"] == 0.5
    assert result["absent"]["partial"] == 1
    assert result["absent"]["matched_rate"] == 0.0
    assert metrics.skill_outcomes_by_truth([]) == {}
