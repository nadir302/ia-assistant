"""Private-corpus adapter mechanics (synthetic fixtures only — no real CVs)."""

import io
import json
import zipfile

from fpdf import FPDF

import private_adapter


def _pdf_bytes(lines):
    pdf = FPDF()
    pdf.set_font("Helvetica", size=10)
    pdf.add_page()
    for line in lines:
        pdf.set_x(10)
        pdf.multi_cell(190, 6, line)
    return bytes(pdf.output())


def _docx_bytes(paragraphs):
    def esc(s):
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    body = "".join(
        "<w:p><w:r><w:t xml:space=\"preserve\">%s</w:t></w:r></w:p>" % esc(p)
        for p in paragraphs
    )
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>%s</w:body></w:document>" % body
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("word/document.xml", xml)
    return buf.getvalue()


def _write_pair(tmp_path, stem, lines, annotation):
    (tmp_path / f"{stem}.pdf").write_bytes(_pdf_bytes(lines))
    (tmp_path / f"{stem}.annotation.json").write_text(
        json.dumps(annotation, ensure_ascii=False), encoding="utf-8"
    )


SECRET_EXCERPT = "EXTRAIT-SENSIBLE-NE-DOIT-PAS-APPARAITRE"


def test_adapter_builds_items_without_copying_excerpts(tmp_path):
    _write_pair(
        tmp_path,
        "cv_001",
        ["Jane Doe", "Skills", "Python, SQL", "Experience", "Developer - X (2020 - Present)", "- Built Python APIs.", "Education", "Bachelor of Science, University, 2019"],
        {
            "id": "eval_private_001",
            "lang": "en",
            "document_type": "single_column",
            "consent": True,
            "skills_present": [{"skill": "python", "excerpt": SECRET_EXCERPT}, {"skill": "sql", "excerpt": "SQL queries"}],
            "skills_absent": ["kubernetes"],
            "skills_negated": [],
            "relevant_years": 6,
            "education_level": "licence",
            "education_in_progress": False,
        },
    )
    _write_pair(
        tmp_path,
        "cv_002",
        ["Jean Dupont", "Competences", "Java", "Experience", "Developpeur - Y (2019 - Present)", "- Developpement Java.", "Formation", "Master en informatique, Universite, 2018"],
        {
            "id": "eval_private_002",
            "lang": "fr",
            "document_type": "two_column",
            "consent": True,
            "skills_present": [{"skill": "java", "excerpt": SECRET_EXCERPT}],
            "skills_absent": [],
            "skills_negated": ["python"],
            "relevant_years": 7,
            "education_level": "master",
            "education_in_progress": False,
        },
    )

    corpus = private_adapter.build_private_corpus(tmp_path)
    items = corpus["items"]
    assert [i["id"] for i in items] == ["eval_private_001", "eval_private_002"]
    assert corpus["stats"]["extraction_ok"] == 2

    dumped = json.dumps(corpus, ensure_ascii=False)
    assert SECRET_EXCERPT not in dumped

    first, second = items
    assert first["job"]["required_skills"] == ["python", "sql", "kubernetes"]
    assert first["annotations"]["required_present"] == ["python", "sql"]
    assert first["annotations"]["declared_relevant_years"] == 6
    assert first["job"]["experience_level"] == "6 years"
    assert first["pages"] >= 1 and first["cv_text"]
    assert second["annotations"]["required_negative_context"] == ["python"]
    assert "python" in second["annotations"]["required_absent"]
    assert second["job"]["education_requirement"] == "Master"


def test_adapter_handles_unreadable_pdf_without_crashing(tmp_path):
    (tmp_path / "cv_001.pdf").write_bytes(b"%PDF-broken-content-not-a-real-pdf")
    (tmp_path / "cv_001.annotation.json").write_text(
        json.dumps({"id": "eval_private_001", "lang": "en", "skills_present": [], "relevant_years": 0, "education_level": "none"}),
        encoding="utf-8",
    )
    corpus = private_adapter.build_private_corpus(tmp_path)
    item = corpus["items"][0]
    assert item["cv_text"] == ""
    assert "extraction_failed" in item["tags"]
    assert corpus["stats"]["extraction_failed"] == 1


def test_adapter_main_prints_counts_only(tmp_path, capsys):
    _write_pair(
        tmp_path,
        "cv_001",
        ["Jane Doe", "Skills", "Python", "Education Bachelor of Science University 2019"],
        {"id": "eval_private_001", "lang": "en", "skills_present": [{"skill": "python", "excerpt": SECRET_EXCERPT}], "education_level": "licence"},
    )
    out = tmp_path / "sub" / "private_corpus.json"
    code = private_adapter.main(["--private-dir", str(tmp_path), "--out", str(out)])
    captured = capsys.readouterr()
    assert code == 0
    assert SECRET_EXCERPT not in captured.out
    assert "items=1" in captured.out
    assert out.exists()
    assert SECRET_EXCERPT not in out.read_text(encoding="utf-8")


def test_adapter_extracts_synthetic_docx(tmp_path):
    (tmp_path / "cv_003.docx").write_bytes(_docx_bytes([
        "Synthetic Candidate",
        "Skills",
        "Python, SQL",
        "Experience",
        "Developer - X (2020 - Present)",
        "Education",
        "Bachelor of Science, University, 2019",
    ]))
    (tmp_path / "cv_003.annotation.json").write_text(json.dumps({
        "id": "eval_private_003",
        "lang": "en",
        "document_type": "single_column",
        "consent": True,
        "skills_present": [{"skill": "python", "excerpt": SECRET_EXCERPT}, {"skill": "sql", "excerpt": "SQL"}],
        "skills_absent": ["kubernetes"],
        "skills_negated": [],
        "relevant_years": 5,
        "education_level": "licence",
        "education_in_progress": False,
    }, ensure_ascii=False), encoding="utf-8")

    corpus = private_adapter.build_private_corpus(tmp_path)
    item = corpus["items"][0]
    assert corpus["stats"]["docx"] == 1
    assert corpus["stats"]["extraction_ok"] == 1
    assert "Python" in item["cv_text"]
    assert item["annotations"]["required_present"] == ["python", "sql"]
    assert SECRET_EXCERPT not in json.dumps(corpus, ensure_ascii=False)


def test_adapter_handles_broken_docx_without_crashing(tmp_path):
    (tmp_path / "cv_001.docx").write_bytes(b"this is not a zip archive")
    corpus = private_adapter.build_private_corpus(tmp_path)
    item = corpus["items"][0]
    assert item["cv_text"] == ""
    assert "extraction_failed" in item["tags"]
    assert corpus["stats"]["extraction_failed"] == 1


def test_adapter_pairs_double_extension_and_uppercase_pdf(tmp_path):
    # Manual renames with hidden extensions produced cv_001.pdf.pdf in
    # practice; pairing must tolerate repeated suffixes and .PDF case.
    (tmp_path / "cv_001.pdf.pdf").write_bytes(_pdf_bytes(["Jane Doe", "Skills", "Python, SQL, Docker", "Experience", "Developer - X (2020 - Present)", "- Built Python APIs for clients."]))
    (tmp_path / "cv_001.annotation.json").write_text(
        json.dumps({"id": "eval_private_001", "lang": "en",
                    "skills_present": [{"skill": "python", "excerpt": SECRET_EXCERPT}],
                    "relevant_years": 2, "education_level": "licence"}, ensure_ascii=False),
        encoding="utf-8",
    )
    (tmp_path / "cv_002.PDF").write_bytes(_pdf_bytes(["Jean Dupont", "Competences", "Java, SQL", "Experience", "Developpeur - Y (2019 - Present)", "- Developpement Java pour clients."]))
    (tmp_path / "cv_002.annotation.json").write_text(
        json.dumps({"id": "eval_private_002", "lang": "fr",
                    "skills_present": [{"skill": "java", "excerpt": SECRET_EXCERPT}],
                    "relevant_years": 3, "education_level": "master"}, ensure_ascii=False),
        encoding="utf-8",
    )
    corpus = private_adapter.build_private_corpus(tmp_path)
    assert corpus["stats"]["annotations"] == 2
    assert corpus["stats"]["extraction_ok"] == 2
    assert SECRET_EXCERPT not in json.dumps(corpus, ensure_ascii=False)
