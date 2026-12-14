"""H1.4 skill-reliability tests: negation, boundaries, education proximity, evidence."""

import os

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

from analyzer.matcher import find_skill_evidence  # noqa: E402
from analyzer.schemas import JobInput  # noqa: E402
from scorer import analyze_cv_text  # noqa: E402


def _job(required, education="Bachelor's degree"):
    return JobInput(
        title="Developer",
        description="Build software.",
        required_skills=required,
        preferred_skills=[],
        experience_level="Mid",
        education_requirement=education,
    )


# --- A. Negation matrix (FR/EN) ---------------------------------------------


def test_negation_en_no_experience_with():
    text = "Summary\nNo experience with Python. Strong Java developer.\nExperience\nBuilt Java services with Java."
    assert find_skill_evidence(text, "python") is None


def test_negation_en_have_no_experience_in():
    text = "Summary\nI have no experience in Java.\nExperience\nBuilt Python services."
    assert find_skill_evidence(text, "java") is None


def test_negation_en_no_knowledge_of():
    assert find_skill_evidence("Skills\nNo knowledge of Go.", "go") is None


def test_negation_en_never_used():
    text = "Skills\nNever used React in production.\nExperience\nBuilt Vue apps with Vue.js."
    assert find_skill_evidence(text, "react") is None


def test_negation_en_not_familiar_with():
    assert find_skill_evidence("Skills\nNot familiar with Docker.", "docker") is None


def test_negation_en_without_adjacent():
    text = "Summary\nWithout Python experience, I focus on data analysis and reporting."
    assert find_skill_evidence(text, "python") is None


def test_negation_en_lacks_experience_with():
    text = "Summary\nHe lacks experience with Kubernetes environments."
    assert find_skill_evidence(text, "kubernetes") is None


def test_negation_en_list_extends_to_coordinated_skills():
    text = "Skills\nNo experience with Python, Java or Go.\nExperience\nBuilt Ruby services with Ruby."
    assert find_skill_evidence(text, "python") is None
    assert find_skill_evidence(text, "java") is None
    assert find_skill_evidence(text, "go") is None


def test_negation_then_positive_later_still_matches():
    text = (
        "Summary\nNo experience with Python.\n"
        "Experience\nProfessional Python developer building APIs with Python."
    )
    result = find_skill_evidence(text, "python")
    assert result is not None
    evidence = result[0]
    assert "Professional Python" in evidence


def test_negation_clause_boundary_but_renders_following_skill_positive():
    text = "Summary\nNo experience with Python, but extensive Java experience in production."
    assert find_skill_evidence(text, "python") is None
    assert find_skill_evidence(text, "java") is not None


def test_negation_fr_aucune_experience_unaccented():
    text = "Profil\nAucune experience avec Java.\nCompetences\nPython, Django\nExperience\nDeveloppement Python avec Django."
    assert find_skill_evidence(text, "java") is None


def test_negation_fr_aucune_experience_accented():
    text = "Profil\nAucune expérience en Java.\nCompétences\nPython\nExpérience\nDéveloppement Python."
    assert find_skill_evidence(text, "java") is None


def test_negation_fr_pas_d_experience():
    text = "Profil\nPas d'expérience avec Python.\nCompétences\nJava\nExpérience\nDéveloppement Java."
    assert find_skill_evidence(text, "python") is None


def test_negation_fr_ne_maitrise_pas():
    text = "Compétences\nJe ne maîtrise pas React.\nExpérience\nDéveloppement Vue.js avec Vue."
    assert find_skill_evidence(text, "react") is None


def test_negation_fr_ne_connais_pas():
    text = "Compétences\nJe ne connais pas Docker.\nExpérience\nDéveloppement Python."
    assert find_skill_evidence(text, "docker") is None


def test_negation_fr_jamais_utilise():
    text = "Compétences\nJamais utilisé Kubernetes en production.\nExpérience\nDéveloppement Python."
    assert find_skill_evidence(text, "kubernetes") is None


def test_negation_fr_sans_experience():
    text = "Profil\nSans expérience en Go.\nCompétences\nPython\nExpérience\nDéveloppement Python."
    assert find_skill_evidence(text, "go") is None


def test_negation_fr_ne_possede_pas_de_competences():
    text = "Profil\nNe possède pas de compétences en Rust.\nCompétences\nPython\nExpérience\nDéveloppement Python."
    assert find_skill_evidence(text, "rust") is None


def test_negation_fr_clause_boundary_mais():
    text = "Profil\nAucune expérience avec Python, mais solide expérience Java en production."
    assert find_skill_evidence(text, "python") is None
    assert find_skill_evidence(text, "java") is not None


def test_positive_controls_still_match():
    assert find_skill_evidence("Summary\n5 years of experience with Python.\nExperience\nBuilt APIs with Python.", "python") is not None
    assert find_skill_evidence("Profil\n3 ans d'expérience en Java.\nExpérience\nDéveloppement Java.", "java") is not None
    assert find_skill_evidence("Compétences\nMaîtrise de Python et Django.", "python") is not None
    assert find_skill_evidence("Summary\nExperienced in Java development.", "java") is not None


def test_scorer_negated_required_skill_is_unverified_not_matched():
    cv = "Jane Doe\n\nSummary\nNo experience with Python. Strong Java developer.\n\nExperience\nBuilt Java services with Java and Spring Boot.\n\nEducation\nBachelor of Science in Computer Science\nUniversity of Paris, 2019"
    result = analyze_cv_text(cv, _job(["python", "java"]))
    matched = {m.skill for m in result.matching_skills}
    assert "python" not in matched
    assert "java" in matched
    unverified = {u.requirement for u in result.unverified_requirements}
    assert "python" in unverified
    # related-sibling partial must not resurrect a negated skill either
    assert not any(p.requirement == "python" for p in result.partial_matches)


# --- C. Skill boundaries -----------------------------------------------------


def test_boundary_javascript_does_not_credit_java():
    text = "Skills\nJavaScript, React\nExperience\nBuilt JavaScript apps with React."
    assert find_skill_evidence(text, "java") is None
    assert find_skill_evidence(text, "javascript") is not None


def test_boundary_java_does_not_credit_javascript():
    text = "Skills\nJava, Spring Boot\nExperience\nBuilt Java services with Spring."
    assert find_skill_evidence(text, "javascript") is None
    assert find_skill_evidence(text, "java") is not None


def test_boundary_cpp_does_not_credit_csharp_and_vice_versa():
    cpp_text = "Skills\nC++, CMake\nExperience\nBuilt C++ systems."
    cs_text = "Skills\nC#, .NET Core\nExperience\nBuilt C# services."
    assert find_skill_evidence(cpp_text, "c#") is None
    assert find_skill_evidence(cpp_text, "c++") is not None
    assert find_skill_evidence(cs_text, "c++") is None
    assert find_skill_evidence(cs_text, "c#") is not None


def test_boundary_bare_c_credits_neither_cpp_nor_csharp():
    text = "Skills\nC programming\nExperience\nBuilt C programs."
    assert find_skill_evidence(text, "c++") is None
    assert find_skill_evidence(text, "c#") is None


def test_boundary_react_native_does_not_credit_react():
    text = "Skills\nReact Native\nExperience\nBuilt React Native apps."
    assert find_skill_evidence(text, "react") is None


def test_boundary_react_alone_matches():
    text = "Skills\nReact\nExperience\nBuilt React apps."
    assert find_skill_evidence(text, "react") is not None


def test_boundary_node_red_does_not_credit_node_js():
    text = "Skills\nNode-RED\nExperience\nBuilt Node-RED flows."
    assert find_skill_evidence(text, "node.js") is None


def test_boundary_node_alone_matches_node_js_alias():
    # Taxonomy alias design: bare "Node" colloquially denotes the Node.js runtime.
    text = "Skills\nNode\nExperience\nBuilt Node servers."
    assert find_skill_evidence(text, "node.js") is not None


def test_boundary_databases_are_distinct():
    assert find_skill_evidence("Skills\nNoSQL, MongoDB\nExperience\nBuilt MongoDB apps.", "sql") is None
    assert find_skill_evidence("Skills\nPostgreSQL\nExperience\nBuilt PostgreSQL apps.", "sql") is None
    assert find_skill_evidence("Skills\nSQL\nExperience\nBuilt SQL queries.", "postgresql") is None
    assert find_skill_evidence("Skills\nPostgreSQL\nExperience\nBuilt PostgreSQL apps.", "postgresql") is not None


def test_boundary_google_does_not_credit_go():
    text = "Skills\nGoogle Cloud\nExperience\nDeployed services on Google Cloud."
    assert find_skill_evidence(text, "go") is None
    assert find_skill_evidence("Skills\nGolang\nExperience\nBuilt Go services.", "go") is not None


def test_boundary_dotnet_alone_does_not_credit_csharp():
    assert find_skill_evidence("Skills\n.NET Core\nExperience\nBuilt .NET services.", "c#") is None
    assert find_skill_evidence("Skills\nASP.NET\nExperience\nBuilt ASP.NET sites.", "c#") is None
    assert find_skill_evidence("Skills\n.NET C#\nExperience\nBuilt C# services.", "c#") is not None


# --- B. Education proximity / planned ---------------------------------------


_EDU_BASE = (
    "Jane Doe\nPython Developer\n\nSkills\nPython\n\n"
    "Experience\nDeveloper - X (2020 - Present)\nBuilt Python APIs.\n\n"
    "Education\n{lines}\n"
)


def _education(lines):
    result = analyze_cv_text(_EDU_BASE.format(lines=lines), _job(["python"]))
    entry = result.education_analysis[0]
    return result.score_breakdown.education, entry.status, entry.note


def test_education_completed_degree_not_poisoned_by_experience_present():
    score, status, _note = _education("Bachelor of Science in Computer Science\nUniversity of Paris, 2019")
    assert (score, status) == (100, "matched")


def test_education_present_on_separate_project_line_is_not_in_progress():
    # Exact pattern of the 6 H1.1 corpus false positives.
    score, status, _note = _education(
        "Bachelor of Science in Computer Science\nUniversity of Paris, 2019\nFinal year project (2025 - Present)"
    )
    assert (score, status) == (100, "matched")


def test_education_in_progress_same_line_en():
    score, status, note = _education("Master of Science in Computer Science (in progress)\nUniversity of Paris")
    assert (score, status) == (25, "partial")
    assert "in progress" in note.lower()


def test_education_in_progress_same_line_fr():
    score, status, _note = _education("Licence en informatique (en cours)\nUniversité de Paris")
    assert (score, status) == (25, "partial")


def test_education_in_progress_date_range_same_line():
    score, status, _note = _education("Bachelor of Science in Computer Science (2022 - Present)\nUniversity of Paris")
    assert (score, status) == (25, "partial")


def test_education_planned_is_unverified_no_points():
    score, status, note = _education("Master of Science planned for 2027\nUniversity of Paris")
    assert score is None
    assert status == "unverified"
    assert "planned" in note.lower()


def test_education_planned_fr_is_unverified_no_points():
    score, status, note = _education("Master en informatique prévu en 2027\nUniversité de Paris")
    assert score is None
    assert status == "unverified"
    assert "planned" in note.lower()


# --- D. Evidence traceability ------------------------------------------------


def test_evidence_experience_section_kind_and_high_confidence():
    cv = (
        "Jane Doe\n\nSkills\nPython\n\nExperience\n"
        "Developer - X (2020 - Present)\n- Built Python APIs serving millions of users."
    )
    result = analyze_cv_text(cv, _job(["python"], education=""))
    match = next(m for m in result.matching_skills if m.skill == "python")
    assert match.kind == "experience"
    assert match.section == "experience"
    assert match.confidence == "high"
    item = next(e for e in result.evidence if e.skill == "python")
    assert item.kind == "experience"
    assert item.text in cv


def test_evidence_skills_list_only_is_declared_not_experience():
    cv = "Jane Doe\n\nSkills\nPython, React, TypeScript\n\nExperience\nSales Associate - Shop (2020 - Present)\nCustomer service."
    result = analyze_cv_text(cv, _job(["python"], education=""))
    match = next(m for m in result.matching_skills if m.skill == "python")
    assert match.kind == "declared"
    assert match.confidence == "medium"


def test_evidence_projects_section_kind_project_medium():
    cv = "Jane Doe\n\nProjects\nBuilt a Python chatbot for fun.\n\nExperience\nSales Associate - Shop (2020 - Present)\nCustomer service."
    result = analyze_cv_text(cv, _job(["python"], education=""))
    match = next(m for m in result.matching_skills if m.skill == "python")
    assert match.kind == "project"
    assert match.confidence == "medium"


def test_evidence_summary_only_is_declared_not_experience():
    cv = "Jane Doe\n\nSummary\nPython developer with experience building APIs.\n\nExperience\nSales Associate - Shop (2020 - Present)\nCustomer service."
    result = analyze_cv_text(cv, _job(["python"], education=""))
    match = next(m for m in result.matching_skills if m.skill == "python")
    assert match.kind == "declared"


def test_evidence_negated_mention_never_presented_as_evidence():
    cv = "Jane Doe\n\nSummary\nNo experience with Python.\n\nExperience\nBuilt Java services with Java."
    result = analyze_cv_text(cv, _job(["python"], education=""))
    assert not any(m.skill == "python" for m in result.matching_skills)
    assert not any(e.skill == "python" for e in result.evidence)


def test_evidence_incidental_mention_in_interests_is_unverified_not_absent():
    cv = "Jane Doe\n\nInterests\nPython cooking recipes and travel photography.\n\nExperience\nChef - Bistro (2019 - Present)\nSeasonal menus."
    result = analyze_cv_text(cv, _job(["python"], education=""))
    assert not any(m.skill == "python" for m in result.matching_skills)
    reasons = {u.requirement: u.reason for u in result.unverified_requirements}
    assert "python" in reasons
    assert "not confirmed absent" in reasons["python"]
