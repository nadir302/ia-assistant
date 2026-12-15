# Rapport — Dernières modifications au sein de l'IA

| Champ | Valeur |
|---|---|
| Date | 2026-12-15 |
| Branche | `feature/ai-quality` |
| Commits couverts | `165f48c` (implémentation V3 du moteur), `d248b83` (re-gel golden), `ac471f5` (DOCX adaptateur éval), `16e8c00` (1er run H2.3 réel) |
| Périmètre | Service AI (`ai-service/`) + adaptateur d'évaluation lié |

## 1. Résumé

La dernière refonte du moteur IA (Master Prompt V3) a ajouté, **sans changer la formule de score approuvée** : calibration par offre, confiance globale, couvertures preuve/vérification séparées, statuts unifiés sur chaque exigence, rapport candidat structuré (rôles, réalisations, langues, certifications, projets), numéros de page des preuves, détection d'attributs protégés à titre informatif (jamais scorés), et traçabilité complète de la configuration utilisée par analyse. Preuve de non-régression : sur le corpus synthétique de 200 cas, **toutes les métriques et tous les scores sont strictement identiques** au baseline précédent (diff = horodatage seul).

## 2. Modifications par fichier

### `ai-service/scorer.py` (+187 lignes)

- **Calibration recruiter** : poids par offre acceptés uniquement s'ils sont valides (3 composantes, chacune ∈ [0,1], somme = 1,0) ; sinon retour déterministe aux poids historiques 60/25/15. Les couvertures sont calculées avec les poids effectifs, avec garde contre les dénominateurs nuls (poids zéro).
- **Compétences obligatoires** (`mandatory_skills`) : n'affectent **aucun point** ; elles priorisent seulement les questions d'entretien et l'affichage.
- **Confiance globale** `confidence_level` (LOW/MEDIUM/HIGH) : règle déterministe à partir de la couverture de vérification et de la couverture de preuves. Jamais utilisée comme entrée du score.
- **Couvertures décomposées** : `evidence_coverage` (part des critères applicables réellement prouvée par le CV) distinguée de `verification_coverage` (part vérifiable dans le document).
- **Statuts unifiés** sur chaque ligne du rapport par exigence : MATCH, PARTIAL_MATCH, NO_EVIDENCE, NOT_VERIFIABLE, NOT_APPLICABLE (composante non spécifiée par l'offre → aucune lacune ni question générée).
- **Extractions structurées branchées** sur le texte neutralisé (les instructions injectées ne peuvent donc créer aucun rôle/réalisation) : rôles, réalisations, langues, certifications, projets.
- **Attributs protégés** : mention dans les limitations quand âge/nationalité/photo sont détectés ; jamais scorés, genre jamais inféré.
- **Provenance** : chaque analyse enregistre `scoring_version: "2.0"` et `scoring_config` (poids effectifs, obligatoires, gabarit, source).

### `ai-service/analyzer/matcher.py` (+215 lignes)

- `extract_professional_roles` : titre, entreprise, années, emploi actuel, durée fusionnée, pertinence (relevant/partially/not_related/insufficient_info), compétences mentionnées dans le bloc du rôle.
- `extract_achievements` : lignes d'expérience contenant une mesure explicite (%, nombres, durées) — jamais inférées.
- `extract_languages` / `extract_certifications` / `extract_projects` : entrées par section avec preuve ; langues inconnues ignorées plutôt que devinées.
- `detect_protected_attributes` : détection étroite (âge, nationalité, photo) à but informatif.
- Cache `lru_cache` des motifs de compétences compilés.

### `ai-service/analyzer/schemas.py` (+64 lignes)

- `JobInput` : `scoring_weights`, `mandatory_skills`, `calibration_template` (additifs, optionnels).
- `EvidenceItem.page` et `RequirementReport` : `unified_status`, `mandatory`, `page`.
- Nouveaux modèles : `RoleExperience`, `AchievementItem`, `CandidateInfoItem`, `ProjectItem`, `InterviewFocus`.
- `AnalysisResult` : `confidence_level`, `evidence_coverage`, `verification_coverage`, `scoring_version`, `scoring_config`, `experience_roles`, `achievements`, `languages`, `certifications`, `projects`, `interview_structure`, `protected_attributes_detected`.

### `ai-service/analyzer/extractor.py` (+29 lignes)

- **Offsets de pages** (`page_starts`) : position de départ de chaque page extraite dans le texte final, utilisée uniquement pour attribuer chaque preuve à sa page (1-based). Nettoyage/déduplication désormais par segment de page, avec le même garde-fou de longueur qu'avant.

### `ai-service/config.py` / `app.py`

- `SCORING_VERSION = "2.0"` (sémantique H2.1b + H2.2 + calibration) ; `analysis_version` reste `"1.0"` pour compatibilité.
- `app.py` transmet les offsets de pages au scorer (aucun autre changement).

### Tests ajoutés (`ai-service/tests/`)

- `test_master_prompt_v3.py` : calibration (défaut = historique, override valide, fallback invalide, poids zéro), obligatoires d'abord, statuts unifiés (5 cas), couvertures, confiance, extraction structurée, attributs protégés non scorés, pages des preuves.
- `test_fairness_counterfactual.py` : invariance du score face aux changements de nom, genre, âge, nationalité, photo (EN + FR).

### Hors service AI, lié à l'évaluation

- `eval/private_adapter.py` (`ac471f5`) : **support DOCX** pour l'adaptateur H2.3 uniquement (extraction stdlib zip/XML de `word/document.xml`) — l'API produit reste PDF-only. +2 tests synthétiques.
- Golden re-gelés (`d248b83`) pour les champs additifs, après preuve chiffrée d'absence de tout changement de score.

## 3. Règles de scoring préservées (vérifiées)

- Poids par défaut **60/25/15**, formule inchangée (seuls les poids effectifs validés remplacent les constantes quand une offre les redéfinit).
- PARTIAL_MATCH = **0 point** ; bonus préféré **+1/compétence, plafond +5**, visible dans `score_breakdown.preferred_bonus`.
- **0/0 → composante `null`**, aucune renormalisation silencieuse ; les `null` contribuent 0 point et plafonnent le score (couvertures affichées).
- Preuves = sous-chaînes exactes du texte ; absence de preuve = non vérifié, jamais preuve d'absence.

## 4. Validation exécutée

| Vérification | Résultat |
|---|---|
| Suite AI (pytest) | **182 passed** (dont équité contrefactuelle et V3) |
| Harnais eval (pytest) | **35 passed** ; golden OK après re-gel justifié |
| Corpus synthétique 200 cas | Métriques **identiques** au baseline précédent (différences : horodatage seul) ; déterminisme 200/200 |
| Premier CV réel déposé (H2.3) | Extraction OK (FR, 2 pages), qualité OK, langue détectée fr — **métriques H2.3 en attente d'annotation** |

## 5. Limites connues de ces modifications

- Aucune **valeur calibrée** sur CV réels : les gabarits résolvent tous aux poids historiques tant que H2.3 n'a pas tourné sur données annotées.
- Extraction structurée par sections/motifs : les langues avec niveau entre parenthèses (« English (native) ») ne sont pas parsées ; les titres de rôle viennent de la première ligne du bloc ; les réalisations exigent un chiffre explicite. Non extrait = absent du rapport, jamais inventé.
- DOCX : supporté uniquement dans l'adaptateur d'évaluation, **pas** dans l'API produit (PDF uniquement). OCR : toujours absent (PDF scannés → 422 documenté).
- Déploiement : ces modifications sont locales (`feature/ai-quality`) ; le service AI en ligne fonctionne encore sur l'ancien code tant qu'aucun déploiement n'est autorisé.
