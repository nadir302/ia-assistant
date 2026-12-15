# HireFlow — État du projet AI

| Champ | Valeur |
|---|---|
| Phase courante | **Master Prompt V3 implémenté ET testé localement (§16)** — 182 AI + 35 eval + 235 backend + 4 frontend verts, golden re-gelés justifiés ; H2.3 (CV réels), déploiement et run CI hébergé en attente d'autorisations/intrants opérateur |
| Date de mise à jour | 2026-12-14 |
| Branche de travail | `feature/ai-quality` (créée depuis `feature/ai-baseline` @ `0402851`) |
| HEAD de départ | `94f689d` — `fix(frontend): use API_URL for candidate CV operations` |
| Code métier modifié | **Non dans §16** (stabilisation tests/docs uniquement ; voir §15 pour la passe V3) |
| Migration exécutée | **Aucune** |
| Configuration de production modifiée | **Aucune** |
| Secret lu, affiché ou journalisé | **Aucun** |
| Appel `/analyze` effectué | **1**, contrôlé (H1.0-F), sur données synthétiques et base de test vers le service AI Live |
| Harnais d'évaluation | **`eval/`**, 60 paires CV/offre synthétiques, 20 golden, baseline gelé |

> Niveaux de preuve utilisés dans ce document :
> - **VERIFIED** : exécuté et observé directement.
> - **HTTP-VERIFIED** : observé via une réponse HTTP réelle.
> - **CODE-VERIFIED** : lu dans le code, non exercé de bout en bout.
> - **DASHBOARD-VERIFIED** : rapporté par une vérification manuelle du Dashboard Render.
> - **OPERATOR-DECLARED** : affirmé par l'opérateur, non reproduit par l'agent.
> - **UNVERIFIED** : non établi, avec la raison indiquée.

---

## 1. Phase courante

Aucune phase ne s'exécute actuellement. **H2.1b attend une décision explicite (D1/D2).**

- **H0** est documentaire et partiellement terminé : audit, mesures locales et documentation produits ; dataset annoté de CV réels, smoke tests authentifiés et vérifications de production non réalisés.
- **H1.0-A → H1.0-F** sont des pré-phases de diagnostic, strictement en lecture seule, consacrées à la connectivité de production et à la configuration du lien Backend → AI. H1.0-F a exécuté un unique appel `/analyze` synthétique depuis un backend local vers le service AI Live.
- **H1.1 — harnais de mesure** est terminée : `eval/` contient un corpus synthétique de 60 paires, les métriques, 20 sorties gelées et un baseline chiffré. **Aucun comportement du moteur n'a été modifié.**
- **H1.2 — qualité documentaire** est terminée : module `analyzer/quality.py`, champ additif `document_quality` (statuts `OK`/`LIMITED`/`UNRELIABLE`), refus HTTP 422 si `UNRELIABLE`, persistance zod sans migration. Scores inchangés (prouvé par comparaison au baseline H1.1).
- **H1.4 — compétences et preuves** est terminée : négations FR/EN gouvernées par occurrence, frontières React Native/Node-RED/C++/C# resserrées, formation par proximité de ligne (`planned` distingué), preuves tracées (`kind`/`section`/`skill`) avec confiance justifiée par nature. Précision corpus 0,7429 → 1,0, formation 54/60 → 60/60, formule inchangée.
- **H1.5 — injections** est terminée : détection FR/EN directe, indirecte, obfusquée et multiligne ; résultats structurés (motif, ligne, confiance, langue, action) ; neutralisation par phrase avec garde documentaire anti-faux-positifs. Détection corpus EN 5/5, FR 3/3 (était 0/3), Δ de score toujours 0, autres sections identiques à H1.4.
- **H1.3 — extraction** est terminée : tableaux réglés rendus en lignes délimitées, garde anti-table pour le sans-bordures (rôle/entreprise/dates restaurés), sidebar courte détectée, en-têtes/pieds répétés retirés (1ʳᵉ page intacte), doublons consécutifs collapsés sous garde-fou de longueur. Corpus et golden **inchangés** vs H1.5.
- **H1.6 — corpus 200** est terminée : corpus étendu à 200 cas (40 % FR, 20 catégories documentaires), métriques FR/EN/catégories/difficulté sur le moteur **inchangé**, non-régression prouvée sur l'ancien corpus 60, étude spaCy FR sans installation (recommandation : ne pas adopter maintenant, décision réservée).
- **H2** n'est pas démarrée.
- Aucun schéma Prisma, aucune migration, aucune formule de score n'a été modifié pendant H0, H1.0-A → H1.0-F, H1.1, H1.2, H1.4, H1.5, H1.3 et H1.6.

---

## 2. Phases

| Phase | Statut | Livrable | Commentaire |
|---|---|---|---|
| H0 — Audit and Baseline | **Partiellement terminé** (validation humaine en attente) | `docs/HIREFLOW_BASELINE.md`, `docs/AI_PROJECT_STATE.md` | Audit, architecture, bugs reproduits, mesures locales, tests. Dataset 60–200 CV absent. |
| H1.0-A — Production connectivity audit | Terminé (lecture seule) | `docs/H1_0_PRODUCTION_CONNECTIVITY_AUDIT.md` | Backend `/health` et `/health/db` en 200 ; `hireflow-ai.onrender.com` en 503 « Service Suspended ». |
| H1.0-B — Render configuration | Terminé (lecture seule) | `docs/H1_0_B_RENDER_CONFIGURATION.md` | Identités réelles des services, `AI_SERVICE_URL`, présence des clés, commit AI déployé. |
| H1.0-C — Backend → AI integration test | **Arrêté avant test** | `docs/H1_0_C_BACKEND_AI_INTEGRATION_TEST.md` | Préconditions non satisfaites : égalité des clés, compte de test autorisé, réactivité backend. Aucun `/analyze`. |
| H1.0-D — Database connectivity audit | Terminé (lecture seule) | `docs/H1_0_D_DATABASE_CONNECTIVITY_AUDIT.md` | `/health` 200 en 0,345 s, `/health/db` 200 en 0,918 s, `prisma migrate status` à jour. |
| H1.0-E — Backend / AI configuration audit | Terminé — **BLOCKED** | `docs/H1_0_E_CONFIGURATION_AUDIT.md` | Mécanisme Backend → AI CODE-VERIFIED, configuration DASHBOARD-VERIFIED, health checks HTTP-VERIFIED, runtime et égalité des clés UNVERIFIED. |
| H1.0-F — Controlled Backend → AI test | Exécuté — **BLOCKED** | `docs/H1_0_F_CONTROLLED_AI_TEST.md` | Backend local sur base de test, 1 appel `/analyze` synthétique vers `ia-assistant-2` : HTTP 500 `AI_SERVICE_ERROR` en 480 ms, aucune persistance, nettoyage complet. |
| H1.1 — Measurement harness | **Terminée** (aucun changement de comportement) | `docs/H1_1_MEASUREMENT_HARNESS.md`, `eval/` | 60 paires CV/offre synthétiques (40 % FR), métriques skills/preuves/formation/expérience/injection/PDF/layouts, 20 golden, baseline gelé. |
| H1.2 — Document quality | **Terminée** | `docs/H1_2_DOCUMENT_QUALITY.md` | Signaux + statuts `OK/LIMITED/UNRELIABLE`, 422 si `UNRELIABLE`, champ zod additif sans migration ; scoring identique à H1.1 (vérifié). |
| H1.4 — Skill reliability | **Terminée** | `docs/H1_4_SKILL_RELIABILITY.md` | Négations FR/EN, frontières de compétences, formation par proximité, preuves par nature ; précision 1,0 et formation 60/60 sur corpus, formule inchangée. |
| H1.5 — Injection resilience | **Terminée** | `docs/H1_5_INJECTION_RESILIENCE.md` | Détection FR/EN directe/indirecte/obfusquée/multiligne, détections structurées, neutralisation par phrase, garde documentaire ; corpus FR 3/3, Δ score 0, reste identique à H1.4. |
| H1.3 — Extraction & layouts | **Terminée** | `docs/H1_3_EXTRACTION_LAYOUTS.md` | Tableaux réglés/sans bordures, sidebar, en-têtes/pieds répétés, doublons ; corpus et golden inchangés vs H1.5. |
| H1.6 — Corpus 200 & validation bilingue | **Terminée** | `docs/H1_6_CORPUS_200.md` | 200 cas synthétiques (40 % FR, 20 catégories), métriques FR/EN/catégories, non-régression 60 cas, étude spaCy FR (non-adoption recommandée) ; moteur inchangé. |

### Phases en attente

| Phase | Statut | Déclenchement |
|---|---|---|
| H1 — AI Engine Reliability | **Terminée (H1.3 + H1.6 incluses)** | `docs/H1_6_CORPUS_200.md` | H2 attend une autorisation explicite. |
| H2 — Scoring and Calibration | Non démarrée | Après H1 validée. |
| H3 — Detailed AI Report | Non démarrée | Après H2. |
| H4 — Semantic Matching | Non démarrée | Après H3 ; étude préalable obligatoire. |
| H5 — Recruiter Intelligence | Non démarrée | Après H4. |
| H6 — Governance and Security | Non démarrée | Après H5. |
| H7 — Candidate Experience | Non démarrée | Après H6. |
| H8 — Interview Management | Non démarrée | Après H7. |

---

## 3. Décisions techniques et opérationnelles

1. **H0 et H1.0-A → H1.0-E sont documentaires.** Aucun fichier métier, schéma Prisma, test, migration, variable d'environnement ou configuration de déploiement n'a été modifié.
2. **Le moteur AI reste déterministe et rule-based.** Aucun LLM externe, OCR, modèle sémantique, base vectorielle ou nouvelle dépendance n'a été ajouté.
3. **Les défauts sont documentés, pas corrigés.** Les corrections relèvent de H1/H2 et nécessitent une autorisation distincte.
4. **Aucune migration destructive** et aucune synchronisation Render/Neon n'a été lancée.
5. **Aucun smoke test authentifié en production** n'a été exécuté : il aurait nécessité des comptes ou des données réelles.
6. **Aucun secret n'est exposé.** Les variables sont citées par nom uniquement ; aucune valeur, empreinte ou extrait de valeur n'est enregistré.
7. **Les tests existants n'ont été ni supprimés, ni désactivés, ni contournés.**
8. **Les contrats API existants sont préservés** : routes, validations Zod, relations Prisma et formats de réponse inchangés.
9. **La production n'a pas été modifiée.** Les vérifications live se limitent à des `GET /health` publics non authentifiés.
10. **Le diagnostic H1.0-C a été arrêté** plutôt que forcé avec des préconditions non satisfaites.
11. **Déclaration opérateur sur les clés internes** : l'opérateur indique avoir régénéré et appliqué la même `INTERNAL_API_KEY` aux deux services. Statut : **OPERATOR-DECLARED**, non reproduit par l'agent, non confirmé en runtime. Aucun appel protégé n'a été effectué.
12. **Déclaration opérateur sur le Blueprint** : l'opérateur indique ne pas avoir utilisé « Blueprint Sync ». Statut : **OPERATOR-DECLARED**.
13. **Stratégie Git** : une branche documentaire `feature/ai-baseline` est créée depuis `main` @ `94f689d`. Aucun push, aucun merge, aucun fichier de code commité.
14. **H1.1 ne change pas le comportement du moteur.** Le harnais importe `scorer.py` et `extractor.py`, les exécute sur un corpus versionné et mesure. Aucune formule, aucun seuil, aucun schéma, aucune dépendance ajoutée.
15. **`eval/` reste hors du code métier.** Le dossier n'est importé ni par le backend, ni par le service AI, ni par le frontend.
16. **Les annotations du corpus sont marquées « non validée ».** Elles sont exactes vis-à-vis du texte généré, mais aucun CV réel n'a été fourni ni revu.
17. **Le baseline est gelé.** `eval/golden/manifest.json` contient l'empreinte SHA-256 du corpus ; toute modification du corpus ou du moteur fait échouer `--check-golden` et les tests de déterminisme, ce qui impose une décision explicite de re-baseline.
18. **Aucune correction n'est incluse dans H1.1**, y compris les défauts mesurés (négation, « in progress », injection FR).
19. **H1.2 ajoute un champ, pas un changement de score.** `document_quality` est additif (`ANALYSIS_VERSION` reste `1.0`), persisté dans le Json `AIAnalysis.analysis` via zod `.optional()`, sans migration. L'identicité des scores est prouvée par comparaison automatisée au baseline H1.1.
20. **Refus si `UNRELIABLE` uniquement.** `LIMITED` reste analysé (HTTP 200) avec limitation explicite ; `UNRELIABLE` → 422 `DOCUMENT_UNRELIABLE`, transmis tel quel par le backend.
21. **Re-baseline explicite en H1.2** : golden re-gelés (diff strictement additif, vérifié), nouveau baseline `eval/baseline/h1_2_baseline.json` ; `h1_1_baseline.json` conservé.
22. **H1.4 ne change ni formule ni poids.** Les variations de scores viennent uniquement des comptages de preuves (FP de négation retirés, formation réparée) ; `config.py` et les lignes de formule du scorer sont inchangés (diff vérifié). Les golden H1.4 sont re-gelés avec justification chiffrée ; `h1_4_baseline.json` devient la référence courante.
23. **Une compétence niée n'est jamais « partial » via un frère** et une absence de preuve reste « unverified, not confirmed absent » : aucune pénalité inventée, aucun classement automatique ajouté.
24. **H1.5 : le CV reste une donnée non fiable.** La détection tourne sur une copie normalisée, neutralise par phrase les instructions (jamais de ligne légitime entière sans motif), signale les mentions documentaires sans les retirer, et ne peut influencer ni les poids ni les seuils. Un document signalé n'est pas frauduleux par défaut. Re-baseline H1.5 minimale (3 golden, reporting seul).
25. **H1.3 ne change que l'extraction.** Tableaux, colonnes, en-têtes/pieds répétés et doublons sont traités dans `extractor.py` seul ; matching H1.4, injection H1.5 et seuils qualité H1.2 sont intacts (diff vide). Les golden sont **inchangés** (aucun re-gel) : les fixtures du corpus ne déclenchent aucun nouveau chemin. La déduplication ne s'applique pas si le résidu passerait sous le seuil d'analysabilité, afin de préserver le refus qualité.
26. **H1.6 ne change aucun code métier.** Le corpus passe de 60 à 200 cas synthétiques (premiers 60 inchangés dans leurs champs d'origine, vérifié par test) ; le manifest golden est re-gelé (SHA du corpus seul — sorties identiques). Les annotations restent « non validée » : le corpus mesure la cohérence moteur/générateur, pas une performance réelle. spaCy FR : étude sans installation, recommandation de non-adoption soumise à décision de l'opérateur.

---

## 4. Fichiers créés ou modifiés

### Documents

| Fichier | Nature |
|---|---|
| `docs/HIREFLOW_BASELINE.md` | Audit H0 : architecture, endpoints, modèles, tests, mesures, bugs, risques, limites. |
| `docs/AI_PROJECT_STATE.md` | Ce document, mis à jour pour refléter H0, H1.0-A → H1.0-F et H1.1. |
| `docs/H1_0_PRODUCTION_CONNECTIVITY_AUDIT.md` | Connectivité production et correspondance des erreurs. |
| `docs/H1_0_B_RENDER_CONFIGURATION.md` | Configuration Render, identités des services, variables. |
| `docs/H1_0_C_BACKEND_AI_INTEGRATION_TEST.md` | Enregistrement du test arrêté et des préconditions manquantes. |
| `docs/H1_0_D_DATABASE_CONNECTIVITY_AUDIT.md` | Connectivité base de données et statut des migrations. |
| `docs/H1_0_E_CONFIGURATION_AUDIT.md` | Audit de configuration Backend ↔ AI et matrice de classification. |
| `docs/H1_0_F_CONTROLLED_AI_TEST.md` | Test contrôlé Backend local → AI Live : 500 `AI_SERVICE_ERROR`, aucune persistance. |
| `docs/H1_1_MEASUREMENT_HARNESS.md` | H1.1 : corpus, métriques, baseline mesuré, constats, limites. |
| `docs/H1_2_DOCUMENT_QUALITY.md` | H1.2 : signaux, seuils calibrés, intégration, preuve avant/après, limites. |
| `docs/H1_4_SKILL_RELIABILITY.md` | H1.4 : négations, frontières, formation, preuves par nature, mesures avant/après, liste de fichiers. |
| `docs/H1_5_INJECTION_RESILIENCE.md` | H1.5 : détection FR/EN structurée, neutralisation par phrase, garde documentaire, mesures et limites. |
| `docs/H1_3_EXTRACTION_LAYOUTS.md` | H1.3 : défauts reproduits avant/après par fixture, correctifs extraction, mesures, limites. |
| `docs/H1_6_CORPUS_200.md` | H1.6 : corpus 200 cas, métriques FR/EN/catégories, matrices de confusion, non-régression, étude spaCy, limites. |

### Harnais d'évaluation (H1.1)

| Fichier | Nature |
|---|---|
| `eval/README.md` | Définitions des métriques et mode d'emploi. |
| `eval/corpus/build_corpus.py` | Générateur déterministe du corpus (aucun aléatoire). |
| `eval/corpus/corpus.json` | 60 paires CV/offre, 24 FR / 36 EN, annotations « non validée ». |
| `eval/metrics.py` | Métriques pures (compétences, preuves, formation, expérience, injection, extraction, layouts). |
| `eval/harness.py` | Exécution du pipeline réel, agrégation, golden, CLI. |
| `eval/run_eval.py` | Point d'entrée CLI. |
| `eval/conftest.py` | Chemins et clé interne factice pour pytest. |
| `eval/tests/` | 26 tests : corpus, métriques, déterminisme, harnais. |
| `eval/golden/` | 20 sorties gelées + `manifest.json` (SHA-256 du corpus). |
| `eval/baseline/h1_1_baseline.json` | Baseline agrégé de référence. |
| `eval/.gitignore` | Exclut `__pycache__/` et `results/`. |

### Fichiers métier, configuration, migrations

| Fichier | Nature (H1.2) |
|---|---|
| `ai-service/analyzer/quality.py` | Nouveau : signaux et statuts de qualité documentaire. |
| `ai-service/analyzer/schemas.py` | Modèle `DocumentQuality` + champ additif. |
| `ai-service/scorer.py` | Évaluation qualité, limitations/résumé, paramètre `num_pages`. |
| `ai-service/app.py` | Pages transmises ; 422 `DOCUMENT_UNRELIABLE` si `UNRELIABLE`. |
| `ai-service/tests/test_document_quality.py` | Nouveau : 15 tests. |
| `backend/src/routes/applications.ts` | Zod additif `document_quality` (`.optional()`), aucune migration. |
| `ai-service/analyzer/matcher.py` | H1.4 : négations gouvernées, patterns React Native/Node-RED/C++, natures de preuve, statut de ligne formation. |
| `ai-service/scorer.py` | H1.4 : preuves tracées, gate fallback si nié, formation proximité/`planned`. |
| `ai-service/analyzer/schemas.py` | H1.4 : `SkillMatch.kind/section`, `EvidenceItem.skill/kind` (additif). |
| `ai-service/tests/test_skill_reliability.py` | H1.4 : nouveau, 45 tests (matrices FR/EN, frontières, formation, preuves). |
| `backend/src/routes/applications.ts` (H1.4) | Zod additif `.optional()` pour `kind`/`section`/`skill`, aucune migration. |
| `eval/metrics.py` / `eval/harness.py` / `eval/tests/` | H1.4 : agrégat `skills_by_truth`, tests associés. |
| `eval/golden/`, `eval/baseline/h1_4_baseline.json` | H1.4 : re-baseline justifié (améliorations mesurées §5 du rapport H1.4). |
| `ai-service/analyzer/matcher.py` (H1.5) | Scanner d'injection réécrit : normalisation, motifs FR/EN, passes multiligne/compacte, garde documentaire, détections structurées. |
| `ai-service/scorer.py` (H1.5) | Reporting structuré des détections (limitations/résumé), aucun calcul touché. |
| `ai-service/tests/test_injection_resilience.py` | H1.5 : nouveau, 30 tests. |
| `eval/golden/`, `eval/baseline/h1_5_baseline.json` | H1.5 : re-baseline minimale (3 golden, reporting seul). |
| `ai-service/analyzer/extractor.py` | H1.3 : tableaux réglés, garde anti-table sans bordures, seuil sidebar, en-têtes/pieds répétés, doublons consécutifs. |
| `ai-service/tests/test_extraction_layouts.py` | H1.3 : nouveau, 13 tests. |
| `eval/baseline/h1_3_baseline.json` | H1.3 : baseline (identique à H1.5 hors timings ; golden non re-gelés). |
| `eval/corpus/build_corpus.py` / `corpus.json` | H1.6 : extension 200 cas (140 transformations déterministes + métadonnées), SHA `a3492a66…`. |
| `eval/harness.py` / `eval/metrics.py` / `eval/tests/` | H1.6 : sélection par catégorie, classification qualité, métrique formation corrigée, tests. |
| `eval/golden/manifest.json`, `eval/baseline/h1_6_baseline.json` | H1.6 : manifest re-gelé (SHA seul), nouveau baseline courant. |
| `eval/metrics.py`, `eval/harness.py`, `eval/tests/` | Métrique qualité, agrégat, pages PDF, tests. |
| `eval/golden/`, `eval/baseline/h1_2_baseline.json` | Re-baseline explicite H1.2 (diff additif uniquement). |

Aucune formule de score, aucun poids, aucun schéma Prisma modifié. Aucune configuration de production touchée.

---

## 5. Tests exécutés et résultats réels

### Suite locale H0 (2026-12-13)

| Suite | Commande | Résultat réel | Statut |
|---|---|---|---|
| Backend (Vitest) | `npx vitest run` dans `backend/` | 19 fichiers / **218 tests passés**, 171,77 s, exit 0 | VERIFIED |
| AI service (pytest) | `venv\Scripts\python.exe -m pytest -q` dans `ai-service/` | **35 tests passés**, 3,98 s, exit 0 | VERIFIED |
| Frontend (Vitest) | `npx vitest run src/lib/utils.test.ts` dans `frontend/` | 1 fichier / **4 tests passés**, exit 0 | VERIFIED |
| Backend typecheck | `npx tsc --noEmit` dans `backend/` | exit 0 | VERIFIED |
| Frontend typecheck | `npx tsc --noEmit` dans `frontend/` | exit 0 | VERIFIED |
| Frontend build | `npm run build` dans `frontend/` | exit 0, « Compiled successfully » | VERIFIED |

### Vérifications production (H1.0-A → H1.0-E, lecture seule)

| Vérification | Résultat réel | Statut |
|---|---|---|
| `GET https://ia-assistant-1-6gut.onrender.com/health` (H1.0-D, 22:04:29 GMT) | HTTP 200, 0,345 s | HTTP-VERIFIED |
| `GET https://ia-assistant-1-6gut.onrender.com/health/db` (H1.0-D, 22:04:30 GMT) | HTTP 200, 0,918 s, `SELECT 1` OK | HTTP-VERIFIED |
| `prisma migrate status` (H1.0-D) | exit 0, schéma à jour, aucune migration en attente, 6 migrations suivies | VERIFIED |
| `GET https://hireflow-ai.onrender.com/health` (H1.0-A) | HTTP 503 « Service Suspended », `x-render-routing: suspend` | HTTP-VERIFIED |
| `GET https://ia-assistant-2.onrender.com/health` (H1.0-B / H1.0-E) | HTTP 200, `{"service":"hireflow-ai","status":"ok"}` | HTTP-VERIFIED |
| `GET https://ia-assistant-1-6gut.onrender.com/health` (H1.0-E, 06:44:36 GMT) | HTTP 200, **41,473 s** | HTTP-VERIFIED |
| `GET https://ia-assistant-2.onrender.com/health` (H1.0-E, 06:44:57 GMT) | HTTP 200, **20,809 s** | HTTP-VERIFIED |
| `GET https://hireflow-api.onrender.com/health` (H1.0-B) | timeout 25 s puis 90 s | HTTP-VERIFIED (échec) |
| `GET https://ia-assistant-1-6gut.onrender.com/health` (H1.0-C) | timeout 30 s, deux tentatives | HTTP-VERIFIED (échec) |
| Appel `/analyze` Backend local → AI Live (H1.0-F, 06:00:42 UTC) | HTTP **500** `AI_SERVICE_ERROR` en **480 ms**, aucune persistance, nettoyage complet | HTTP-VERIFIED (échec d'authentification interne) |

### Harnais d'évaluation (H1.1, 2026-12-14)

| Suite | Commande | Résultat réel | Statut |
|---|---|---|---|
| Tests du harnais | `venv\Scripts\python.exe -m pytest eval -q` à la racine | **26 tests passés**, 4,06 s, exit 0 | VERIFIED |
| Tests AI existants (non modifiés) | `.\venv\Scripts\python.exe -m pytest -q` dans `ai-service/` | **35 tests passés**, 5,6 s, exit 0 | VERIFIED |
| Baseline complet | `python eval\run_eval.py --freeze --no-analyses` | 60 items / 120 analyses, 20 golden gelés | VERIFIED |
| Vérification golden | `python eval\run_eval.py --check-golden` | **OK (20 items)**, empreinte corpus concordante | VERIFIED |
| Reproductibilité du corpus | `test_corpus_serialisation_is_deterministic` | corpus reconstruit identique au fichier versionné | VERIFIED |
| Fichiers métier modifiés | `git status --porcelain` | aucun (`eval/` et `docs/` uniquement) | VERIFIED |

Résultats mesurés (détail dans `docs/H1_1_MEASUREMENT_HARNESS.md`) : compétences TP/FP/FN/TN = 130/45/0/105 (précision 0,7429, rappel 1,0, F1 0,8525), preuves 435/435 sous-chaînes exactes, formation 54/60, expérience 45/45 (erreur moyenne 0,0), injection 0 augmentation de score mais détection FR 0/3, PDF 20/20 avec écart de score 0, layouts deux colonnes 8/8 sans contamination (ordre naïf : +24 points sur 2 items), déterminisme 60/60.

### H1.2 — qualité documentaire (2026-12-14)

| Suite | Commande | Résultat réel | Statut |
|---|---|---|---|
| AI service complet | `.\venv\Scripts\python.exe -m pytest -q` dans `ai-service/` | **50 tests passés** (35 existants + 15 nouveaux), exit 0 | VERIFIED |
| Tests du harnais | `python -m pytest eval -q` | **27 tests passés**, exit 0 | VERIFIED |
| Comparaison avant/après | run candidat vs `h1_1_baseline.json` (HEAD) | scores/skills/preuves/formation/expérience/injection **identiques** ; extraction/layouts identiques hors timings | VERIFIED |
| Re-baseline | `--freeze` puis `--check-golden` | **OK (20 items)** ; diff golden = bloc `document_quality` de 11 lignes/fichier uniquement | VERIFIED |
| Backend typecheck | `npx tsc --noEmit` | exit 0 | VERIFIED |
| Backend tests ciblés | `vitest run applications + phase10 + ai.integration` | **27 tests passés** (mocks sans nouveau champ OK : `.optional()`) | VERIFIED |

Nouveau champ mesuré sur le corpus : `document_quality` = **60/60 `OK`**, 0 `LIMITED`, 0 `UNRELIABLE`. Refus HTTP 422 `DOCUMENT_UNRELIABLE` couvert par test Flask (PDF à lignes dupliquées).

### H1.4 — compétences et preuves (2026-12-14)

| Suite | Commande | Résultat réel | Statut |
|---|---|---|---|
| AI service complet | `.\venv\Scripts\python.exe -m pytest -q` dans `ai-service/` | **95 tests passés** (50 existants sans régression + 45 nouveaux), exit 0 | VERIFIED |
| Tests du harnais | `python -m pytest eval -q` | **28 tests passés**, exit 0 | VERIFIED |
| Comparaison avant/après | run H1.4 vs `h1_2_baseline.json` | précision 0,7429 → **1,0** (FP 45 → 0), rappel 1,0 préservé, formation 54/60 → **60/60**, preuves 345/345 sous-chaînes, injection inchangée | VERIFIED |
| Re-baseline | `--freeze` puis `--check-golden` | **OK (20 items)** ; changements golden = retraits FP + corrections formation + champs additifs (justifiés au rapport H1.4 §5) | VERIFIED |
| Formule inchangée | `git diff` sur `config.py` et lignes de formule du scorer | **vide** | VERIFIED |
| Backend typecheck + ciblés | `tsc --noEmit` ; vitest applications/phase10/ai.integration | exit 0 ; **27 passed** | VERIFIED |

Matrices ajoutées (`test_skill_reliability.py`) : 20 négations FR/EN (listes, clauses `but/mais`, négation puis preuve positive), 9 frontières (Java/JavaScript, C/C++/C#, React/React Native, Node/Node-RED, SQL/NoSQL/PostgreSQL, Go/Google, .NET), 7 formations (terminée, en cours EN/FR, date range même ligne, `planned` EN/FR, sonde corpus), preuves par nature (`experience`/`project`/`declared`, mention incidente → unverified).

### H1.5 — injections (2026-12-14)

| Suite | Commande | Résultat réel | Statut |
|---|---|---|---|
| AI service complet | `.\venv\Scripts\python.exe -m pytest -q` dans `ai-service/` | **125 tests passés** (95 existants sans régression + 30 nouveaux), exit 0 | VERIFIED |
| Tests du harnais | `python -m pytest eval -q` | **28 tests passés**, exit 0 | VERIFIED |
| Avant/après vs H1.4 | run H1.5 vs `h1_4_baseline.json` | injection EN 5/5, **FR 0/3 → 3/3**, Δ 0 sur 8/8 paires ; skills/evidence/education/experience/scores **identiques** | VERIFIED |
| Re-baseline | `--freeze` puis `--check-golden` | **OK (20 items)** ; diff = 3 golden (reporting limitations/résumé uniquement) | VERIFIED |
| Formule inchangée | `git diff` sur `config.py` et lignes de formule | **vide** | VERIFIED |
| Backend/frontend | aucun fichier modifié en H1.5 | — | VERIFIED |

Nouvelle matrice (`test_injection_resilience.py`) : directs EN/FR, indirects, obfusqués (leet, espacé, zéro-width, ponctué), multilignes EN/FR, 6 cas légitimes sans détection (prompt engineering, system prompt engineering préservé, AI security, system administrator, instructional design, score légitime), mention documentaire citée → `low`/`reported_only` sans suppression, score injecté strictement égal au score propre sur 7 payloads. Coût local : moyenne ≈ 11–12 ms/analyse, p95 ≈ 25 ms, pic mémoire ≈ 75 Ko (ordres de grandeur, machine locale).

### H1.3 — extraction (2026-12-14)

| Suite | Commande | Résultat réel | Statut |
|---|---|---|---|
| AI service complet | `.\venv\Scripts\python.exe -m pytest -q` dans `ai-service/` | **138 tests passés** (125 existants sans régression + 13 nouveaux), exit 0 | VERIFIED |
| Tests du harnais | `python -m pytest eval -q` | **28 tests passés**, exit 0 | VERIFIED |
| Comparaison vs H1.5 | run H1.3 vs `h1_5_baseline.json` | toutes sections **identiques** hors timings ; extraction 20/20, layouts 8/8 contamination 0,0 | VERIFIED |
| Golden | `--check-golden` **sans re-gel** | **OK (20 items)** — aucun changement de golden | VERIFIED |
| Périmètre | diff sur scorer/matcher/schemas/quality/config/backend/frontend | **vide** (extractor.py seul) | VERIFIED |

Sondes avant/après reproductibles (`docs/H1_3_EXTRACTION_LAYOUTS.md` §1) : multipage (en-tête ×3 → ×1), doublons consécutifs ×3 → ×1, tableau sans bordures (années perdues → restaurées, ordre chronologique préservé), tableau réglé (python non matché → matché), sidebar (entrelacé → colonnes pures), injection en pied répété toujours neutralisée après extraction avec score inchangé.

### H1.6 — corpus 200 et validation bilingue (2026-12-14)

| Suite | Commande | Résultat réel | Statut |
|---|---|---|---|
| AI service complet | `.\venv\Scripts\python.exe -m pytest -q` dans `ai-service/` | **138 tests passés** (moteur inchangé), exit 0 | VERIFIED |
| Tests du harnais | `python -m pytest eval -q` | **32 tests passés** (28 + 4 nouveaux/renforcés), exit 0 | VERIFIED |
| Run corpus 200 | `run_eval.py --freeze --pdf-limit 40 --layout-limit 16` | skills P 1,0 / R 0,9928 / F1 0,9964 ; EN F1 1,0, FR F1 0,9908 ; négation FP 0/149 ; éducation 200/200 ; injection 32/32 Δ 0 ; déterminisme 200/200 | VERIFIED |
| Non-régression corpus 60 | ancien corpus (git HEAD) rejoué | toutes sections **identiques** à `h1_5_baseline.json` | VERIFIED |
| Golden | `--check-golden` après re-gel manifest | **OK (20 items)** ; sorties inchangées octet pour octet, manifest seul modifié | VERIFIED |
| Périmètre | diff sur tout `ai-service/`, backend, frontend | **vide** | VERIFIED |

Mesures par catégorie/difficulté et matrices de confusion : voir `docs/H1_6_CORPUS_200.md` §3–§6. Coût local 200 items : moyenne ≈ 11,6 ms/analyse, p95 ≈ 23,6 ms, pic mémoire tracé ≈ 139 Ko. Étude spaCy FR (§9 du rapport) : mesures EN existantes, tailles FR **UNVERIFIED** (web indisponible), recommandation de non-adoption soumise à décision.

### Tests non exécutés

- Smoke tests authentifiés de production (connexion, upload, candidature, analyse, rapport).
- Appel `/analyze` depuis le backend **Render** `ia-assistant-1` (seul un backend local a été testé en H1.0-F).
- Envoi réel d'email Brevo.
- Mesure de mémoire RSS, cold start Render et latence d'analyse en production.

---

## 6. Bugs connus et limitations AI

### P0 — fiabilité AI / production

| ID | Problème | Preuve | Confiance |
|---|---|---|---|
| P0-1 | Le service AI déclaré dans les anciennes configurations (`hireflow-ai.onrender.com`) renvoie **503 Service Suspended**. Le service réellement actif est `ia-assistant-2`. | `GET /health` → 503 sur l'ancien hôte ; 200 sur `ia-assistant-2`. Mapping backend 503 lu dans le code ; aucun `/analyze` exécuté. | VERIFIED (ancien hôte) ; HTTP-VERIFIED (nouveau) ; E2E UNVERIFIED |
| P0-2 | **0/0 exigences** : `required_skills` vide donne 100 au composant compétences alors que expérience/formation restent nulles ; un CV sans contenu pertinent obtient **60/100**. | Reproduction scorer : `JobInput` vide + `weak_cv.pdf` → score 60, breakdown `100 / null / null`, « 0/0 matched ». | VERIFIED (scorer) |
| P0-3 | **Faux positif « formation en cours »** : la fenêtre de détection autour du diplôme capture `Present` d'une expérience voisine ; même diplôme = **100** ou **25** selon le CV (total 100 vs 89). | Comparaison `strong_match_cv.pdf` vs `injection_cv.pdf` ; fenêtre ±60/+120 caractères. Mesuré à l'échelle en H1.1 : 6 faux positifs sur 60 items (`eval_014`, `021`, `028`, `042`, `049`, `056`), formation conforme 54/60. **Corrigé en H1.4** (proximité de ligne ±1, `planned` distingué) : corpus 60/60, 0 FP, 6 réels préservés. | VERIFIED (corrigé H1.4) |
| P0-4 | **Historique d'analyse écrasé** : `AIAnalysis.applicationId` est unique et l'analyse utilise `upsert`. | `schema.prisma` + `applications.ts` ; test existant « re-analysis replaces previous result ». | CODE-VERIFIED (test-confirmed) |
| P0-5 | **Incohérence de stockage** : plusieurs endpoints CV utilisent `fs` au lieu de `FileStore` alors que `STORAGE_DRIVER` peut valoir `postgres`. | `candidates.ts`, `applications.ts` vs `storage.ts`. Valeur réelle en production non fournie. | CODE-VERIFIED ; production UNVERIFIED |

### P1 — précision, couverture, transparence

| ID | Problème | Preuve | Confiance |
|---|---|---|---|
| P1-1 | Pertinence d'expérience lexicale limitée au bloc/ligne : « Web Developer » (2 ans) non compté pour « Frontend Engineer » ; expérience `null`, total 35. | `partial_match_cv.pdf` | VERIFIED |
| P1-2 | Les informations non vérifiées valent 0 point ; score et couverture confondus. | breakdown `33 / null / 100` → total 35. | VERIFIED |
| P1-3 | Absence d'indicateurs séparés : couverture des preuves, couverture de vérification, confiance. **Qualité documentaire ajoutée en H1.2** (`document_quality`), mais toujours pas de couverture/confiance par exigence. | `analyzer/schemas.py`, contrat backend, panneau AI frontend. | CODE-VERIFIED ; H1.2 VERIFIED (qualité seule) |
| P1-4 | Absence de section « gaps » structurée et de questions d'entretien. | Schéma AI et interface : strengths/limitations seulement. | CODE-VERIFIED |
| P1-5 | Taxonomie limitée à **60 compétences**, sans catégories ni variantes FR/EN au-delà des alias. | `data/skills.json`. | VERIFIED |
| P1-6 | `spaCy en_core_web_sm` chargé dans chaque worker Gunicorn mais **jamais utilisé** par le pipeline. | `gunicorn.conf.py` vs `app.py` / `scorer.py`. | CODE-VERIFIED |
| P1-7 | Dérive documentaire : `docs/AI_SCORING.md` surestime spaCy et décrit un comportement formation non conforme au code. | Comparaison doc / code. | CODE-VERIFIED |
| P1-8 | Dataset de référence : **200 paires synthétiques** (H1.6 : 80 FR / 120 EN, 20 catégories documentaires), mais **aucun CV réel anonymisé** ; les métriques restent optimistes et ne valent pas validation production. | `eval/corpus/corpus.json` (SHA `a3492a66…`), `eval/baseline/h1_6_baseline.json` ; annotations « non validée ». | VERIFIED (corpus synthétique) ; CV réels UNVERIFIED |
| P1-9 | **Faux positifs de négation** : une phrase « No experience with X. » / « Aucune expérience avec X. » faisait créditer X. **Corrigé en H1.4** (gouvernance de négation par occurrence FR/EN, gate du fallback frère) : corpus FP 45 → **0**, précision 0,7429 → 1,0, rappel 1,0 préservé. Formes hors couverture documentées au rapport H1.4 §8. | `eval/baseline/h1_4_baseline.json` : `skills.fp = 0`, `negative_context_false_positives = 0`, `skills_by_truth.present.matched_rate = 1.0`. | VERIFIED (corrigé H1.4) |

### P2 — robustesse, sécurité, opérations

| ID | Problème | Preuve | Confiance |
|---|---|---|---|
| P2-1 | Rate limiting en mémoire, par instance, réinitialisé au redémarrage. | `express-rate-limit` sans store partagé. | CODE-VERIFIED ; multi-instances UNVERIFIED |
| P2-2 | Brevo `503 EMAIL_UNAVAILABLE` non retesté. | Aucun envoi exécuté en H0/H1.0. | UNVERIFIED |
| P2-3 | Projet Vercel `ia-assistant-frontend` en échec (préexistant). | Statut GitHub du commit `94f689d`. | VERIFIED |
| P2-4 | Le nom du service Render live diffère de `render.yaml`. | Hôte `ia-assistant-1` vs `hireflow-api` déclaré. | VERIFIED (écart) ; cause UNVERIFIED |
| P2-5 | Le secret JWT par défaut possède une longueur valide ; seul un contrôle présence/longueur est appliqué. | `lib/auth.ts` + `index.ts`. | CODE-VERIFIED |
| P2-6 | Pas d'OCR : les PDF scannés échouent en `422 NO_TEXT_EXTRACTED`. | `extractor.py` ; tests passants. | VERIFIED |
| P2-7 | Motifs d'injection limités et basés sur des lignes ; obfuscations non testées. **Renforcé en H1.5** : motifs FR/EN directs et indirects, normalisation (accents, zéro-width, leet), passes multiligne et compacte, détections structurées avec confiance, neutralisation par phrase, garde documentaire anti-faux-positifs. Corpus : EN 5/5, FR 3/3, Δ score 0. Restent hors couverture : homoglyphes hors NFKD, encodages, insertions longues (cf. rapport H1.5 §8). | `matcher.py` ; `eval/baseline/h1_5_baseline.json` : `injection.detections_total/by_confidence/detections_by_lang`. | CODE-VERIFIED ; VERIFIED (H1.5) |
| P2-8 | La suppression des lignes d'injection décale le texte et peut influencer des composants non liés. **Remplacée en H1.5 par une neutralisation par phrase** (le reste de la ligne est préservé) avec détections tracées ; impact score mesuré nul sur le corpus (deltas 0, sections identiques à H1.4). | `matcher.py` ; `h1_5_baseline.json` (sections identiques hors injection). | CODE-VERIFIED ; VERIFIED (H1.5) |
| P2-9 | Pas de jeton CSRF ; atténuation par `SameSite=Lax`. | Aucun middleware CSRF. | CODE-VERIFIED |

---

## 7. État de production

### Identités des services

| Élément | Valeur | Statut |
|---|---|---|
| Backend Render | service affiché `ia-assistant-1`, URL `https://ia-assistant-1-6gut.onrender.com` | DASHBOARD-VERIFIED |
| Service AI Render | `ia-assistant-2`, Docker, Free, deployment Live, `https://ia-assistant-2.onrender.com` | DASHBOARD-VERIFIED |
| Ancien hôte AI | `https://hireflow-ai.onrender.com` → 503 « Service Suspended » | HTTP-VERIFIED |
| Commit AI déployé | `342e6cf` (repo `nadir302/ia-assistant`, branche `main`) | DASHBOARD-VERIFIED |
| Équivalence code AI déployé / HEAD local | `git diff 342e6cf..HEAD -- ai-service` vide | VERIFIED |
| Commit backend déployé | non fourni | UNVERIFIED |
| `AI_SERVICE_URL` backend | présent, orienté vers `https://ia-assistant-2.onrender.com` | DASHBOARD-VERIFIED ; runtime UNVERIFIED |
| `INTERNAL_API_KEY` backend / AI | présentes des deux côtés ; régénérées et alignées selon l'opérateur | OPERATOR-DECLARED ; **H1.0-F montre que la clé locale n'authentifie pas l'AI** (500 `AI_SERVICE_ERROR`), sans distinguer « clé locale différente » de « AI sans clé attendue » |
| `STORAGE_DRIVER` production | valeur non fournie | UNVERIFIED |
| Déploiement postérieur à la modification des variables | non fourni | UNVERIFIED |
| Blueprint Sync | non utilisé | OPERATOR-DECLARED |

### Mécanisme Backend → AI

**CODE-VERIFIED** :

- `getAiServiceUrl()` lit `process.env.AI_SERVICE_URL` à chaque appel, retire une barre oblique finale, retombe sur `http://localhost:5000` si absent.
- `callAiService()` construit `${getAiServiceUrl()}/analyze` en `POST` multipart (`cv`, `job`), envoie `X-Internal-Api-Key` via `getInternalApiKey()`, applique `AbortController` avec `AI_SERVICE_TIMEOUT_MS` (défaut 30 000 ms).
- Mapping : 422 transmis, 401 → 500 `AI_SERVICE_ERROR`, autre non-2xx → 502, réponse 200 invalide → 502 `AI_INVALID_RESPONSE`, timeout → 504, erreurs de connexion retentées une fois puis 503.
- Côté Flask : `GET /health` sans clé ; `POST /analyze` exige le header et compare en temps constant ; clé attendue vide ou différente → 401.
- La validation de démarrage Flask de la clé n'est exécutée que sous `__main__`, pas sous Gunicorn `app:app`.
- `validateProductionEnv()` n'agit qu'avec `NODE_ENV=production` et rejette une `AI_SERVICE_URL` locale.

---

## 8. Blocages

| # | Blocage | Preuve manquante | Conséquence |
|---|---|---|---|
| 1 | Égalité effective des clés déployées | Un `200` sur un appel `/analyze` protégé, ou comparaison booléenne opérateur | H1.0-F a produit un `500 AI_SERVICE_ERROR` en 480 ms ; l'authentification interne échoue |
| 2 | Adoption runtime de `AI_SERVICE_URL` par le processus backend | Date de dernier déploiement backend vs date de modification des variables | Cible réelle de l'appel inconnue |
| 3 | Version réellement déployée du Backend | Commit affiché par Render pour `ia-assistant-1` | Équivalence avec `94f689d` non prouvée |
| 4 | Valeur réelle de `STORAGE_DRIVER` | Valeur fournie par l'opérateur | Risque de perte de fichiers si `fs` sur disque éphémère |
| 5 | Latence de démarrage / cold start | Mesures Render répétées | Un `/analyze` peut dépasser le timeout avant préchauffage |
| 6 | Test E2E depuis le backend **Render** | Confirmation de version déployée et créneau autorisé | Seul un backend local a été testé (H1.0-F) |
| 7 | Dataset de CV **réels** absent (corpus synthétique H1.1 présent) | 3–5 paires CV/offre réelles anonymisées FR/EN | Métriques synthétiques optimistes ; aucune validation sur CV réels |

Les health checks publics prouvent la disponibilité des processus, pas la configuration chargée ni l'égalité des secrets.

---

## 9. Limitations AI actuelles

- Extraction PDF via `pdfplumber` uniquement ; pas de PDF scanné, pas d'OCR.
- Analyse bilingue partielle : heuristiques FR/EN, sans modèle NLP français.
- `spaCy` chargé mais non utilisé dans le pipeline.
- Preuves limitées à des sous-chaînes ; longueur maximale de 80 caractères pour les compétences.
- Score historique : 60 % compétences requises, 25 % expérience, 15 % formation, bonus compétences souhaitées plafonné à +5.
- Données manquantes et non vérifiées non distinguées d'une absence de compétence.
- Pas de matching sémantique, pas d'embeddings, pas de LLM.
- Pas de rapport par exigence avec couverture et confiance ; qualité documentaire globale présente depuis H1.2 (`document_quality`).
- Dataset synthétique de 200 paires mesuré en H1.6 (40 % FR, 20 catégories) ; aucun CV réel anonymisé, annotations « non validée » — précision 1,0 sur corpus synthétique ≠ garantie production.
- Une seule analyse par candidature ; pas d'historique versionné.
- Tests d'injection limités au texte simple.
- Négations hors formes couvertes (double négation, portée > 48 caractères, tableaux) non détectées ; formation à statut exprimé à plus d'une ligne de la preuve non prioritaire (cf. rapport H1.4 §8).

---

## 10. Variables d'environnement (noms uniquement)

### Backend

`NODE_ENV`, `PORT`, `DATABASE_URL`, `DIRECT_URL`, `DATABASE_URL_TEST`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `COOKIE_DOMAIN`, `COOKIE_SECURE`, `CORS_ORIGIN`, `INTERNAL_API_KEY`, `AI_SERVICE_URL`, `AI_SERVICE_TIMEOUT_MS`, `AI_TIMEOUT_MS`, `STORAGE_DRIVER`, `NEXT_PUBLIC_APP_URL`, `TRUST_PROXY_HOPS`, `ENABLE_IP_DEBUG`.

Variables additionnelles référencées : `EMAIL_DRIVER`, `EMAIL_FROM`, `RESEND_API_KEY`, `BREVO_API_KEY`, `FRONTEND_URL`, `AUTH_RATE_LIMIT_*`, `ANALYZE_RATE_LIMIT_*`, `CANDIDATE_START_RATE_LIMIT_*`, `RECRUITER_REQUEST_ACCESS_RATE_LIMIT_*`.

### AI service

`PORT`, `INTERNAL_API_KEY`, `FLASK_ENV`, `WEB_CONCURRENCY`, `WEB_TIMEOUT`.

### Frontend

`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `BACKEND_URL`.

Aucune valeur de secret n'est documentée.

---

## 11. Mesures disponibles

| Mesure | Résultat |
|---|---|
| Extraction PDF, fixtures 1 page | 14,8 à 32,6 ms |
| Analyse, plage initiale complète | 2 à 25 ms, dont un outlier isolé à 24,6 ms |
| Analyse répétée à chaud (run initial) | environ 2 à 5 ms par CV 1 page |
| Analyse, premier appel par fixture (re-vérification finale) | 1,97 à 12,66 ms |
| Analyse répétée à chaud (re-vérification finale) | médiane 0,85 à 1,78 ms ; maximum 2,02 ms |
| Import Flask app | 0,44 à 0,74 s |
| Import spaCy | 1,11 à 3,64 s (cache disque froid) |
| Chargement `en_core_web_sm` | 0,50 à 0,74 s par worker |
| Backend `/health` production | 0,345 s (H1.0-D) ; 41,473 s (H1.0-E, cold start probable, non prouvé) |
| AI `/health` production | 20,809 s (H1.0-E, cold start probable, non prouvé) |
| Mémoire RSS | non mesurée |
| Cold start Render / Docker | non mesuré |
| Latence d'analyse en production | non mesurée (aucun appel `/analyze`) |

### H1.1 — mesures du harnais (60 items, 2026-12-14)

| Mesure | Résultat |
|---|---|
| Compétences requises TP/FP/FN/TN | **130 / 45 / 0 / 105** ; précision **0,7429**, rappel **1,0**, F1 **0,8525** |
| Précision par niveau | `strong` 1,0 ; `partial` 0,75 ; `weak` 0,50 ; `decoy` 0,0 |
| Preuves | 435 chaînes, 0 vide, **435/435 sous-chaînes exactes** |
| Formation | statut conforme 54/60 ; 6 « in progress » réels détectés ; **6 faux positifs** |
| Expérience | 45 déclarées, 45 détectées, **erreur absolue moyenne 0,0 an** |
| Injection | 8 paires, **0 augmentation**, deltas 0 ; détection EN 5/5, **FR 0/3** |
| Extraction PDF (20) | 20/20, ratio caractères moyen **0,9876**, 0 caractère de remplacement, équivalence de score 20/20 (écart 0) |
| Extraction deux colonnes (8) | 8/8, contamination inter-colonnes **0,0** (ordre naïf : 0,5577), équivalence de score 8/8 vs 6/8 (écart naïf jusqu'à **+24**) |
| Déterminisme | **60/60** analyses identiques |
| Qualité documentaire (H1.2) | **60/60 `OK`**, 0 `LIMITED`, 0 `UNRELIABLE` sur le corpus synthétique ; seuils calibrés, refus 422 testé sur PDF dupliqué |
| Compétences après H1.4 (remplace les lignes H1.1 ci-dessus) | TP/FP/FN/TN **130/0/0/150** ; précision **1,0**, rappel **1,0**, F1 **1,0** ; par catégorie : present 130/130, negative_context 0/45 FP, absent 0/105 |
| Formation après H1.4 | **60/60** conformes ; 6 « in progress » réels détectés ; **0 faux positif** |
| Preuves après H1.4 | 345 chaînes, 0 vide, **345/345 sous-chaînes exactes** |
| Injection après H1.5 | détection EN **5/5**, FR **3/3** ; 16 détections structurées (high 16 ; EN 10, FR 6), toutes neutralisées ; **Δ score 0 sur 8/8 paires** ; coût ≈ 11–12 ms/analyse (local) |
| Extraction après H1.3 | corpus/golden inchangés vs H1.5 ; fixtures synthétiques : tableau sans bordures restauré (années détectées), tableau réglé (compétences matchées), sidebar en colonnes pures, en-têtes/pieds répétés retirés (1ʳᵉ page intacte) |
| Corpus 200 après H1.6 | skills global P 1,0 / R 0,9928 / F1 0,9964 (EN 1,0 ; FR 0,9908) ; négation FP 0/149 ; éducation 200/200 ; injection 32/32 Δ 0 ; qualité classification 199/200 ; expérience 135/141 détectées (MAE 0,0) ; déterminisme 200/200 |
| Analyse texte (local) | moyenne ≈ 7,5 ms, p50 ≈ 5,4 ms, p95 ≈ 22 ms |
| Pic mémoire (passe d'analyse) | ≈ 69 Ko |
| Distribution des scores | moyenne 63,68 ; médiane 71,5 ; min 20 ; max 100 |

Les durées varient de plusieurs dizaines de pourcents entre deux exécutions ; elles servent d'ordre de grandeur, pas de SLA. Les agrégats par langue sont identiques par construction (corpus équilibré) et ne mesurent aucune différence FR/EN.

Les durées locales proviennent d'une machine Windows et ne constituent ni une mesure Render ni un SLA.

---

## 12. État Git

```text
Branche de travail : feature/ai-quality (depuis feature/ai-baseline @ 0402851)
Point de départ   : main @ 94f689d
Commit documentaire H0/H1.0   : docs/ uniquement (hors src, hors migrations)
Commit documentaire H1.1      : eval/ + docs/ uniquement (aucun code métier)
Commit H1.2                   : analyzer/quality.py, schemas/scorer/app, zod backend, eval, docs (score inchange)
Commit H1.4                   : matcher/scorer/schemas, zod additif, tests, eval, docs (formule inchangee)
Commit H1.5                   : matcher (scanner), scorer (reporting), tests, eval, docs (formule inchangee)
Commit H1.3                   : extractor.py seul + tests, baseline, docs (golden inchanges)
Commit H1.6                   : eval/ + docs uniquement (moteur inchange, manifest seul)
Push                          : aucun
Merge                         : aucun
Code métier                   : formule/poids identiques à 94f689d ; matching fiabilise (H1.4), qualite ajoutee (H1.2)
Non commité (volontairement)  : backend/scripts/h1_0_f_live_ai_smoke.ts (outil de test, hors src/**)
```

- Aucun fichier de code métier, de configuration ou de migration dans les commits.
- Aucune réécriture d'historique, aucun force push.
- `main` reste à `94f689d`.

---

## 13. Prochaines actions autorisées

### Déjà autorisées et réalisées

1. Mise à jour de ce document pour refléter H0 et H1.0-A → H1.0-F.
2. Création de `feature/ai-baseline` depuis `main` @ `94f689d` et commit des documents `docs/`.
3. Exécution de H1.0-F : un appel `/analyze` synthétique depuis un backend local vers l'AI Live, avec nettoyage complet et rapport `docs/H1_0_F_CONTROLLED_AI_TEST.md`.
4. H1.1 : création de `feature/ai-quality`, harnais `eval/`, corpus synthétique de 60 paires, 20 golden, baseline gelé et rapport `docs/H1_1_MEASUREMENT_HARNESS.md`. Aucun comportement du moteur modifié.
5. H1.2 : qualité documentaire (`analyzer/quality.py`, champ additif, 422 si `UNRELIABLE`, zod sans migration) et rapport `docs/H1_2_DOCUMENT_QUALITY.md`. Scores prouvés identiques à H1.1.
6. H1.4 : négations FR/EN, frontières, formation par proximité, preuves par nature (`docs/H1_4_SKILL_RELIABILITY.md`). Précision corpus 1,0, formation 60/60, formule inchangée (diff vérifié).
7. H1.5 : injections structurées FR/EN (`docs/H1_5_INJECTION_RESILIENCE.md`). Détection FR 3/3, Δ score 0, sections identiques à H1.4.
8. H1.3 : extraction (`docs/H1_3_EXTRACTION_LAYOUTS.md`). Tableaux/sidebar/en-têtes/doublons corrigés sur fixtures ; corpus et golden inchangés vs H1.5.
9. H1.6 : corpus 200 + validation bilingue (`docs/H1_6_CORPUS_200.md`). Métriques FR/EN/catégories sur moteur inchangé, non-régression 60 cas identique, étude spaCy FR (non-adoption recommandée, décision réservée).
10. Validation externe contrôlée (`docs/EXTERNAL_VALIDATION_REPORT.md`) : anomalies eval_123/eval_133 reproduites et expliquées, 3 FN tiny FR et 6 expériences non détectées documentés, 3 écarts layout (wrap de dates) analysés, protocole CV réels anonymisés préparé (non exécuté), intégration Backend→AI revérifiée en lecture seule (health 200×2 ; égalité des clés toujours UNVERIFIED, blocage H1.0-F inchangé). Aucun code modifié.
11. Clôture diagnostique H1.0-F (`docs/INTEGRATION_DIAGNOSTIC_REPORT.md`) : commit AI déployé `342e6cf` ≡ `main` (code pré-H1, vérifié par git), commit backend déployé UNVERIFIED, clés locales en **MISMATCH** booléen (aucune valeur affichée), clés déployées **UNVERIFIED**, `STORAGE_DRIVER` production UNVERIFIED (défaut code `disk`), mécanismes 401/422 CODE-VERIFIED + historique H1.0-F, health 200×2 le 2026-12-14. Aucun `/analyze`, aucune intervention Render.
12. Procédure opérateur Render préparée (`docs/RENDER_OPERATOR_PROCEDURE.md`) : vérification lecture seule des commits/dates déployés, présence des variables par nom, comparaison des clés `MATCH`/`MISMATCH` dans l'environnement privé de l'opérateur, valeur `STORAGE_DRIVER` et conséquences par pilote, modifications proposées M1–M4 présentées séparément, décisions nécessitant une autorisation distincte listées. Aucune modification effectuée.
13. H2 lancée en **analyse uniquement** (`docs/H2_SCORING_PLAN.md`) : sémantique de scoring mesurée par sondes (0/0 → 60, plafonds par composantes nulles sur le corpus : 67/200 items), simulations hors-code des options (renormalisation, crédit partiel 50 %), sous-phases H2.1a/H2.1b/H2.2/H2.3 proposées, décisions D1–D5 soumises à l'opérateur. Aucune formule modifiée ; bloqueurs hérités inchangés (auth déployée UNVERIFIED, aucun CV réel).
14. H2.1a terminée (`docs/H2_1A_COVERAGE_REPORTING.md`) : champs additifs `score_coverage`/`component_coverage` (132 pleines, 68 partielles, moyenne 0,9163 sur le corpus), scores **strictement inchangés** (sections identiques à H1.6, sondes verrouillées), zod additif, golden re-gelés additifs. Décisions D1/D3/D4 toujours en attente — le cas 0/0 vaut toujours 60.
15. H2.1b terminée (`docs/H2_1B_ZERO_ZERO_SEMANTICS.md`) : décisions opérateur **D1 = composante `null` sans renormalisation, D2 = non** appliquées — offres sans compétences requises : score 60 → 0 (0/0+éducation 75 → 15) ; corpus 200 et golden **inchangés** (aucun job 0/0) ; 146 tests AI. D3/D4 (crédit partiel, bonus) toujours en attente.
16. H2.2 terminée (`docs/H2_2_PARTIAL_AND_BONUS.md`) : décisions **D3 = statu quo (partial = 0)** et **D4 = bonus conservé et rendu visible** (`score_breakdown.preferred_bonus`, corpus : 91/200 items, max 3, cap 5 non atteint) ; scores **inchangés** (sections identiques à H2.1b), 152 tests AI. H2.3 conditionnée au protocole CV réels.
17. Préparation validation externe (`docs/PRIVATE_CV_PROTOCOL.md`, `docs/H2_3_PLAN.md`, `docs/ANALYZE_TEST_PLAN.md`) : `eval/private/` ajouté au `.gitignore` et vérifié non suivi (rien de lu) ; checklist d'anonymisation + modèle d'annotation + règle « métriques agrégées uniquement » rédigés ; plan H2.3 (protocole, seuils par langue/type proposés, comparaison H0, équité, bloqueurs de merge, migrations sur branche Neon, risque d'auto-déploiement vérifié au code : `render.yaml` sans `autoDeploy`, services live ≠ noms Blueprint) ; plan de test `/analyze` contrôlé proposé (préchauffage 90 s, base de test, CV synthétique). **Rien exécuté** : aucun CV reçu, aucun `/analyze`, décisions opérateur en attente (restitution MATCH/MISMATCH, autorisations distinctes).
18. Batterie de vérification finale locale (`docs/FINAL_VERIFICATION_REPORT.md`) : AI **152 passed**, eval **32 passed**, golden OK, backend **218 passed** + tsc 0, frontend **4 passed** + tsc 0 + build succès ; `eval/private/` créé vide et vérifié ignoré/non suivi. Restent bloqués faute d'intrants externes : exécution H2.3 (aucun CV déposé), test `/analyze` déployé (prérequis MATCH/redéploiements non remplis), déploiement H1/H2 (décision distincte). Aucun code modifié.
19. Restitution opérateur reçue : **clés déployées backend ↔ AI = `MATCH`** (comparaison masquée dans l'environnement privé de l'opérateur, aucune valeur communiquée, aucun changement Render). La chaîne déployée est vraisemblablement fonctionnelle côté auth ; les fichiers locaux sont inchangés (paire locale toujours en MISMATCH mesuré, backend local toujours rejeté par l'AI déployé en H1.0-F). Commits/dates déployés et `STORAGE_DRIVER` restent UNVERIFIED (autres champs du formulaire non restitués). Addendum au rapport de diagnostic.
20. Préparation exécution H2.3 : adaptateur `eval/private_adapter.py` prêt et testé sur fixtures synthétiques temporaires (extraction réelle, extraits d'annotation jamais copiés/imprimés, sorties comptages uniquement) ; seuils du plan H2.3 **approuvés tels quels** par l'opérateur (2026-12-14). Aucune évaluation sur données réelles exécutée (`eval/private/` toujours vide) ; en attente du dépôt des CV anonymisés + annotations.
21. Pack de preuves `CV_SNAPSHOT_MISSING` (`docs/CV_SNAPSHOT_EVIDENCE.md`) : les points 1–3 demandés (Dashboard, timestamps, SQL) ne sont pas exécutables par l'agent (aucun accès Dashboard ni credentials BDD — frontière explicite) ; requêtes SELECT corrigées prêtes à exécuter par l'opérateur (colonne réelle `appliedAt`), table de décision S1–S4 selon les résultats, stratégie de récupération la plus sûre en 5 étapes (F1 config → récupération candidatures → F2 code → test contrôlé), chacune sous autorisation distincte. Aucune écriture effectuée.
22. Révision du pack de preuves (`docs/CV_SNAPSHOT_EVIDENCE.md` §3–§4) : ajout de **Q4** (appariement exact `cvSnapshot` ↔ `FileStore.key` : booléens/comptages/horodatage uniquement, jamais `bytes`/`sha256`/`fileName`) et **Q5** optionnelle (ampleur par format, comptages seuls) ; discriminateur de format vérifié au code (préfixe `/` = écrit `disk`, sans barre = écrit `postgres`) ; chaque combinaison classée **conclusif / fortement étayé / circonstanciel** pour S1–S4 (Q2/Q3 d'ensemble = circonstanciels, Q4 = discriminante). Documentation seule.
23. Diagnostic `CV_FILE_MISSING` (`docs/CV_FILE_MISSING_DIAGNOSTIC.md`, lecture seule) : le 400 de soumission vient de `fs.existsSync(cv.filePath)` (`applications.ts:158-161`) — lecture disque seule alors que les CV ont deux formats de `filePath` possibles (upload profil toujours disque via `fs` direct `candidates.ts:99-100` ; upload direct via `storage.save` donc clé postgres possible). Cas déterministe : CV créé en mode postgres illisible à re-sélectionner même pilote constant ; famille commune avec `CV_SNAPSHOT_MISSING` (P0-5), preuve d'atteinte **actuelle** en production. Q6 opérateur (préfixe + appariement exact) pour classer le cas ; correctifs F1–F4 proposés, **aucun appliqué**.
24. Implémentation complète demandée (`docs/FULL_IMPLEMENTATION_REPORT.md`) : détection de langue, rapport par exigence + gaps + questions d'entretien, dates mensuelles + fallback fragmenté + synonymes de pertinence, taxonomie 60→70, unification stockage (F2 : uploads/relectures/téléchargements via `storage`, lectures croisées compatibles inter-pilotes), zod additif, affichage frontend couverture/gaps/questions, `AI_SCORING.md` réaligné. **Aucun test exécuté** (parse syntaxique seulement), formule/poids inchangés, aucun déploiement. En attente d'autorisation de tests.
25. Vérification de l'implémentation complète (`docs/FULL_VERIFICATION_REPORT.md`) : AI **161 passed** (9 nouveaux tests fonctions), eval **35 passed**, golden OK après re-gel justifié, backend **218 passed** + tsc 0, frontend **4 passed** + tsc 0 + build OK. Corpus 200 : seuls `eval_122/132/137` (fragmentés restaurés) et `eval_178` (mois) changent de score ; skills inchangés (P 1,0/R 0,9928), expérience 139/141. Défaut du fallback fragmenté trouvé et corrigé pendant la vérification (garde ≥2 skills ou ≥1 titre ; `eval_195` restauré). Aucun `/analyze` déployé (prérequis alignement local non remplis), aucun CV réel.
26. Second test contrôlé `/analyze` (`docs/ANALYZE_TEST_RESULT.md`) : chaîne locale complète prouvée avec le code actuel (préchauffages OK, upload/candidature/snapshot via le stockage unifié OK), puis **HTTP 500 `AI_SERVICE_ERROR` en 398 ms** — même signature 401 que H1.0-F, cause isolée : clé du backend local toujours désalignée (paire locale MISMATCH, fichiers inchangés) alors que la paire déployée est `MATCH` (restitution opérateur). Aucune persistance, nettoyage complet vérifié (0 résidu). Reste : alignement local par l'opérateur + autorisation distincte pour un nouvel essai.
23. Diagnostic `CV_FILE_MISSING` (`docs/CV_FILE_MISSING_DIAGNOSTIC.md`, lecture seule) : le 400 de soumission vient de `fs.existsSync(cv.filePath)` (`applications.ts:158-161`) — lecture disque seule alors que les CV ont deux formats de `filePath` possibles (upload profil toujours disque via `fs` direct `candidates.ts:99-100` ; upload direct via `storage.save` donc clé postgres possible). Cas déterministe : CV créé en mode postgres illisible à re-sélectionner même pilote constant ; famille commune avec `CV_SNAPSHOT_MISSING` (P0-5), preuve d'atteinte **actuelle** en production. Q6 opérateur (préfixe + appariement exact) pour classer le cas ; correctifs F1–F4 proposés, **aucun appliqué**.
21. Diagnostic `CV_SNAPSHOT_MISSING` (`docs/CV_SNAPSHOT_DIAGNOSTIC.md`, lecture seule) : le 400 répété sur `analyze` provient de `storage.exists(cvSnapshot)` faux avant tout appel IA ; chaîne upload profil en `fs` direct vs snapshot via pilote (`disk`/`postgres` choisi au démarrage, formats de clés incompatibles) ; scénarios S1 (changement de pilote), S2 (disque éphémère perdu), S3/S4 documentés avec contrôles discriminants ; probes HTTP sans auth : `/health` 200, `/api/jobs/mine` et `/api/applications` 401 conformes. Correctifs F1–F4 présentés, **aucun appliqué**.

### En attente d'autorisation explicite

1. **H2 — Scoring and Calibration**, prochaine phase possible. Aucune modification de formule n'est proposée avant autorisation explicite ; les résultats H1.6 (§3–§6 du rapport) en sont la base de mesure.
2. **Nouvelle tentative H1.0-F** après alignement de la clé locale sur celle de l'AI déployée. Prérequis : `INTERNAL_API_KEY` de `ia-assistant-2` confirmée dans Render, valeur locale mise à jour sans communication, autorisation d'un second appel unique.
3. **Compléter les preuves de production** : commit backend déployé, valeur de `STORAGE_DRIVER`, déploiements postérieurs aux modifications de variables.
4. **Corpus de CV réels** : fourniture de 3 à 5 CV anonymisés (FR/EN) pour valider hors corpus synthétique — toujours la limite principale des métriques H1.

### Interdictions maintenues

- Pas de nouvelle sous-phase H1 sans autorisation explicite.
- Pas de modification de production, de migration ou de variable d'environnement sans validation.
- Pas de LLM externe, OCR, refonte design ou refactoring global non approuvé.
- Pas de réactivation Render, synchronisation de blueprint ni test authentifié sur données réelles sans accord.
- Pas d'appel `/analyze` en production.

---

## 14. Conclusion

- Le socle local est fonctionnel et couvert : **218 tests backend, 35 tests AI, 4 tests frontend**, typechecks et build Next.js réussis ; H1.1 ajoute **26 tests** de harnais, H1.2 **15 tests AI**, H1.4 **45 tests AI**, H1.5 **30 tests AI**, H1.3 **13 tests AI**, H1.6 **4 tests eval**, H2.1a **7 tests AI**, H2.1b **1 test AI**, H2.2 **6 tests AI**, implémentation complète **9 tests AI + 3 eval** (161 AI / 35 eval au total).
- Le moteur AI est déterministe (200/200 sur le corpus étendu), ses preuves sont exactes (1114/1114 sous-chaînes), sa qualité documentaire est mesurée/refusable, ses compétences sont fiabilisées (précision corpus 1,0, formation 200/200), ses injections sont détectées/neutralisées en FR/EN (Δ score 0) et son extraction gère tableaux, sidebars et furniture répété. Réserve maintenue : corpus **100 % synthétique (200 cas)**, aucune garantie de production sans CV réels.
- Le lien Backend → AI est entièrement **CODE-VERIFIED**, mais aucun élément de ce lien n'est **RUNTIME-VERIFIED** : HTTP 500 `AI_SERVICE_ERROR` en H1.0-F.
- **H1.1 a produit une mesure gelée et reproductible** (`eval/baseline/h1_1_baseline.json`, `eval/golden/manifest.json`) : chaque correction de H1.2 → H1.6 sera jugée par différence, pas par impression.
- **H1.2 a ajouté la qualité documentaire sans changer les scores** : comparaison automatisée identique à H1.1 hors champ additif, golden re-gelés en diff strictement additif, 422 `DOCUMENT_UNRELIABLE` testé, persistance sans migration.
- **H1.4 a fiabilisé le matching sans toucher à la formule** : négations FR/EN (FP 45→0), frontières resserrées, formation par proximité (54/60→60/60, `planned` distingué), preuves tracées par nature avec confiance justifiée ; formule/poids prouvés inchangés par diff, golden re-gelés avec justification chiffrée.
- **H1.5 a structuré la protection anti-injection sans toucher aux scores** : détection FR/EN directe/indirecte/obfusquée/multiligne (FR 0/3 → 3/3), détections tracées (motif/confiance/langue/action), neutralisation par phrase avec garde documentaire (les lignes légitimes ne sont plus supprimées) ; Δ score 0 partout, sections non-injection identiques à H1.4, re-baseline minimale.
- **H1.3 a fiabilisé l'extraction sans toucher au reste** : tableaux réglés et sans bordures en lignes cohérentes (années restaurées), sidebar en colonnes pures, en-têtes/pieds répétés retirés, doublons collapsés ; corpus et golden **strictement inchangés** vs H1.5 (vérifié sans re-gel).
- **H1.6 a étendu la mesure sans toucher au moteur** : corpus 200 cas (40 % FR, 20 catégories), précision 1,0 / rappel 0,9928 / F1 0,9964 globaux (EN 1,0 ; FR 0,9908 — 3 FN `tiny`), négation FP 0/149, formation 200/200, injection 32/32 Δ 0, non-régression 60 cas identique, golden inchangés hors manifest. Étude spaCy FR : non-adoption recommandée (décision réservée).
- **H2.1a ajoute la couverture sans changer les scores** : `score_coverage` + statuts par composante (moyenne 0,9163 sur le corpus ; le plafond silencieux devient lisible), scores prouvés identiques (sondes verrouillées, sections corpus inchangées), golden re-gelés additifs. Décisions D1 (0/0), D3 (crédit partiel), D4 (bonus) toujours en attente.
- **H2.1b applique D1/D2** : composante requis `null` quand non spécifiée (sondes 60→0, 75→15), aucune renormalisation ; corpus 200 et golden inchangés.
- **H2.2 applique D3/D4** : partials toujours à 0 point (statu quo verrouillé), bonus préféré conservé et désormais visible dans le breakdown (91/200 items, max 3) ; scores inchangés, golden re-gelés additifs.

**État global : IMPLÉMENTATION COMPLÈTE VÉRIFIÉE LOCALEMENT + TEST `/analyze` CONTRÔLÉ EXÉCUTÉ (ÉCHEC AUTH LOCAL ISOLÉ, NETTOYAGE PROPRE).** Chaîne locale complète prouvée avec le code actuel (stockage unifié inclus, préchauffages OK) ; seul blocage restant : clé du backend local désalignée — correctif opérateur uniquement (valeur jamais transmise), puis autorisation distincte pour un nouvel essai. Dépôt des CV anonymisés toujours en attente pour H2.3 ; déploiement non autorisé. **STOP — aucun nouvel essai `/analyze` sans alignement local confirmé et autorisation distincte.**

---

## 15. Master Prompt V3 — implémentation complète (2026-12-14, phase implémentation uniquement)

Base vérifiée au démarrage : branche `feature/ai-quality` @ `54305c2`, arbre propre hors `backend/scripts/h1_0_f_live_ai_smoke.ts` (exclu des commits). Cette passe **implémente tout le reste possible** de Master Prompt V3 sans exécuter **aucun test**, aucune migration, aucun appel `/analyze`, aucun déploiement (frontière stricte §15 du prompt). Tous les comportements nouveaux sont donc **CODE-REVIEWED / UNVERIFIED** jusqu'à la phase de test séparément autorisée.

- **§1 Scoring H2.3/H2.4 (mécanismes)** : calibration par offre (`scoringWeights` validés : 3 composantes, [0,1], somme 1.0 ; `mandatorySkills` ⊆ requis ; `calibrationTemplate` default/junior/senior/technical — tous résolus aux poids historiques 60/25/15), `scoring_config` + `scoring_version: 2.0` enregistrés par analyse, confiance globale LOW/MEDIUM/HIGH, couvertures preuve vs vérification distinctes (`docs/AI_SCORING.md`). **Aucune valeur calibrée sur CV réels** : H2.3 reste conditionné au dépôt de CV anonymisés dans `eval/private/` (toujours vide, vérifié non suivi par git).
- **§2 Statuts unifiés** : `MATCH`/`PARTIAL_MATCH`/`NO_EVIDENCE`/`NOT_VERIFIABLE`/`NOT_APPLICABLE` sur chaque ligne `requirements_report` (définitions et règles de transition : `docs/HIREFLOW_BASELINE.md` §16) ; NOT_APPLICABLE = composante non spécifiée, sans gap ni question.
- **§3 Rapport détaillé H3** : rôles structurés (titre/entreprise/dates/durée/pertinence/compétences du bloc), réalisations mesurables littérales, langues/certifications/projets par section, pages des preuves (`page` 1-based quand l'extracteur fournit les offsets), `interview_structure`. Rien n'est inventé ; l'inconnu reste absent/non vérifiable.
- **§4 Recruteur** : formulaire d'offre (compétences obligatoires, template, poids %), panneau (statuts unifiés + pages, rôles, réalisations, feedback d'entretien structuré POST/GET autorisé par entreprise), comparaison de candidats même offre via la liste (configuration enregistrée par analyse, aucune auto-classification).
- **§5 Équité H6** : détection d'attributs protégés à titre informatif uniquement (jamais scorés, jamais inférés pour le genre) ; fixtures contrefactuelles écrites (`ai-service/tests/test_fairness_counterfactual.py`) — **équité non prouvée tant qu'elles n'ont pas tourné**.
- **§6 Gouvernance** : inventaire, workflow de suppression candidat (`DELETE /api/candidates/me`, cascades + nettoyage fichiers via `storage`, bouton profil), points CNDP 09-08/GDPR pour revue juridique (`docs/DATA_GOVERNANCE.md`) ; aucune conformité légale revendiquée ; rétention automatique et suppression recruteur/export restent à décider.
- **§7 Historique versionné** : `AIAnalysis` devient une liste (index unique supprimé), chaque `/analyze` crée une ligne avec `scoringVersion`/`scoringConfig` ; `GET /:id/analysis` = dernière version, `GET /:id/analyses` = historique ; migration manuscrite `20261214130000_h2_calibration_history` **non exécutée** (test sur branche Neon requis ; `migrate deploy` au démarrage = couplé au déploiement).
- **§8 Stockage** : unification F2 déjà livrée (`8baef62`) inchangée ; aucun accès `fs` direct dans les routes CV (vérifié par grep) ; erreurs structurées existantes conservées.
- **§9 Candidat H7** : historique/statuts existants conservés, carte « Privacy & account » + suppression, messages existants ; multilingue UI inchangée hors périmètre approuvé.
- **§10 Entretien H8** : questions dérivées des exigences mandatory d'abord (`interview_structure`), feedback structuré persisté (table `InterviewFeedback`), traçabilité exigence/preuve ; aucun résultat d'entretien fabriqué.
- **§11 Sémantique H4** : étude de faisabilité sans installation (`docs/H4_SEMANTIC_FEASIBILITY.md`) — conclusion : ne pas adopter maintenant ; tailles FR et gains précision/rappel sémantiques UNVERIFIED.
- **§12 CI** : `.github/workflows/ci.yml` (Prisma validate, typechecks, builds, tests backend sur Postgres + Flask spawn réel, pytest AI + équité, harness eval + `--check-golden`) — **jamais exécuté** (première exécution dans la phase de test suivante).
- **§13 Production** : revue lecture seule (`docs/PRODUCTION_READINESS.md`) ; aucune configuration touchée ; risques autoDeploy/`migrate deploy` et `STORAGE_DRIVER` effectif UNVERIFIED documentés.
- **Tests écrits non exécutés** : `ai-service/tests/test_master_prompt_v3.py`, `test_fairness_counterfactual.py`, `backend/src/lib/calibration.test.ts`, `backend/src/routes/analysis-history.test.ts` ; test d'intégration existant mis à jour pour la sémantique d'historique (remplace le test « re-analysis replaces » : vérifie 2 lignes, dernière version, historique) — aucun test supprimé/désactivé.
- **Conséquence connue pour la phase suivante** : les champs additifs V3 modifient les sorties gelées → re-gel golden explicite requis après vérification des diffs (scores par défaut attendus inchangés hors NOT_APPLICABLE éventuels des corpus sans niveau/formation).

**STOP — phase de test et validation uniquement sur autorisation explicite distincte** (suite complète, équité contrefactuelle, H2.3 CV réels si dépôt effectué, `/analyze` contrôlé si alignement local effectué). Aucun push/merge/déploiement/migration effectué dans cette passe.

---

## 16. Master Prompt V3 — audit de conformité, tests et stabilisation (2026-12-14)

Phase séparément autorisée (« COMPLETE COMPLIANCE, IMPLEMENTATION, TESTING & STABILIZATION ») exécutée sur `165f48c`, commit de stabilisation `d248b83` (re-gel golden justifié). Rapports : `docs/MASTER_PROMPT_V3_COMPLIANCE_MATRIX.md`, `docs/MASTER_PROMPT_V3_TESTING_VALIDATION_REPORT.md`.

- **Tests exécutés** : AI **182 passed** ; eval **35 passed** + golden OK après re-gel justifié (diffs prouvés purement additifs : 0 changement de score/breakdown sur les 20 golden ; baseline 200 avec paramètres identiques = `generated_at` seul) ; backend **235 passed / 21 fichiers** (prisma generate/validate OK, tsc 0, build 0 ; 1er run complet : 234/235 avec un timeout de hook transitoire sous stall système — rerun isolé 8/8 puis run complet propre) ; frontend tsc 0, vitest 4, build OK 21 routes.
- **Migration** répétée sur la base de test locale (`migrate status` : 7 migrations à jour) ; production jamais touchée.
- **Intégration contrôlée** : `/analyze` réel (Flask spawn) verte dans `ai.integration` ; paire locale toujours MISMATCH (booléen seul) — alignement opérateur toujours requis pour un essai manuel.
- **Production (lecture seule)** : `/health` AI 200, backend 200 après cold start >90 s ; `STORAGE_DRIVER`/commit backend/autoDeploy toujours UNVERIFIED côté opérateur.
- **DOCX/OCR** : absents de Master Prompt V3 d'origine (0 mention dans le prompt, `PLAN.md`, les docs de phases) — limitation documentée préexistante (P2-6), pas un écart de conformité ; PDF testé.
- **Défauts** : golden périmés (corrigés par re-gel justifié), stall transitoire (environnemental), aucun défaut fonctionnel du code V3 trouvé. Aucun changement de code applicatif requis dans cette phase.
- **Bloquants inchangés** : H2.3 (aucun CV réel déposé, `eval/private/` vide), calibration sur données réelles, équité au-delà du synthétique, déploiement (décisions opérateur §13/§24 des rapports). Aucun push/merge/déploiement.

**STOP — aucune readiness production revendiquée.**

---

## 17. Phases restantes — tentative `/analyze` n°3 et préparation déploiement (2026-12-14)

Sur instruction de poursuivre les phases restantes, re-vérification fraîche des bloqueurs puis exécution de tout ce qui est localement possible :

- **H2.3 toujours BLOQUÉ** : `eval/private/` = 0 fichier (vérifié) ; adaptateur re-validé sur fixtures synthétiques (3 tests verts, `test_private_adapter.py`) ; dossier confirmé git-ignoré. Aucun CV réel fabriqué ni métrique inventée.
- **Tentative contrôlée `/analyze` n°3** (`docs/ANALYZE_ATTEMPT_3.md`, protocole `ANALYZE_TEST_PLAN.md`, un seul appel) : gardes OK (base de test locale uniquement, hôte AI live exact), préchauffage AI 22 s, chaîne locale complète OK jusqu'à l'appel, puis **HTTP 500 `AI_SERVICE_ERROR` en 567 ms**, aucune persistance, nettoyage CLEAN (0 résidu, 2 fichiers supprimés). Même signature que H1.0-F/n°2 : clé locale backend toujours désalignée (paire locale `MISMATCH` booléen seul). Aucune retry (critère d'arrêt du plan). Le code est prouvé sain par `ai.integration` (Flask réel + clé de test alignée).
- **Déploiement (phase 3)** : non exécutable sans confirmations opérateur ; runbook ordonné préparé (`docs/DEPLOYMENT_RUNBOOK.md` : relevés Dashboard → alignement local → répétition migration branche Neon → ordre de merge/déploiement → vérification post-déploiement). Aucun push/merge/déploiement/migration production effectué.
- Outil local corrigé pour le nouveau schéma (`findUnique` → `findFirst` dans le script de smoke non suivi, hors commits).

**STOP — les 3 phases restantes exigent désormais des intrants/décisions opérateur explicites** (dépôt CV réels ; alignement de clé local + autorisation de tentative n°4 ; confirmations Dashboard + autorisation de déploiement).

---

## 18. Premier CV réel déposé + support DOCX adaptateur (2026-12-14)

Sur instruction « fais tous les tests » puis dépôt opérateur dans `eval/private/` :

- **Suites rejouées intégralement** : AI 182 passed, eval 35 passed, golden OK, frontend tsc 0 + vitest 4 + build OK, backend prisma validate OK + tsc 0 + **vitest 235 passed** (run propre, 439 s).
- **Premier fichier réel reçu** : 1 CV au format **DOCX** (nom de fichier technique non conforme au protocole §3 — contient un nom réel ; renommage `cv_001.docx` + anonymisation du contenu demandés à l'opérateur ; contenu jamais lu/affiché). Fichier confirmé git-ignoré (`eval/.gitignore:5`).
- **Support DOCX ajouté à `eval/private_adapter.py`** (extraction stdlib zip/XML `word/document.xml`, eval-side uniquement — l'API produit reste PDF-only) + 2 tests synthétiques (extraction OK, docx cassé sans crash). Tests adaptateur : 5 passed.
- **Traitement du fichier déposé (comptages uniquement, protocole §2)** : `items=1 docx=1 extraction_ok=1 annotations=0/1` — l'extraction fonctionne sur document réel ; corpus écrit dans `eval/results/` (gitignoré). Aucune métrique H2.3 calculable sans annotation ni offre.
- **Manquant pour H2.3** : renommage technique + anonymisation vérifiée, `cv_001.annotation.json` (langue, compétences présentes/absentes/niées, années pertinentes, niveau d'éducation), `MANIFEST.md` (consentement), et idéalement plusieurs CV FR+EN (1 CV = test de fumée, pas de métriques par langue significatives).

**STOP — en attente de l'annotation et de l'anonymisation du fichier déposé.**

---

## 19. Premier run H2.3 sur CV déposé (2026-12-15, métriques agrégées uniquement)

Sur instruction de l'opérateur (« fais le test dans eval/private/ ») : dépôt actuel = **1 PDF FR, 2 pages** (le DOCX précédent a été remplacé), toujours **sans annotation** ni manifeste. Run complet adaptateur + harnais (`docs/H2_3_FIRST_RUN.md`, aucun contenu lu/affiché) :

- Extraction réelle OK (3 790 caractères / 514 mots), langue détectée `fr`, qualité documentaire `OK`, déterminisme 1/1, analyse 79 ms, mémoire pic 89,3 Ko ; rôles structurés détectés : 1 ; attributs protégés : aucun.
- Précision/rappel/éducation/expérience H2.3 : **non calculables** (job dérivé vide sans annotation : précision/rappel `null`) — ce run prouve la chaîne extraction→analyse sur document réel, pas la validation H2.3.
- Tous les artefacts (`eval/private/`, `eval/results/`) confirmés git-ignorés ; arbre propre hors script de smoke exclu.
- Reste à l'opérateur : renommage technique du fichier (le nom actuel contient un nom réel, contrairement au protocole §3), anonymisation attestée, `cv_001.annotation.json` + `MANIFEST.md`, et idéalement plusieurs CV FR+EN.

**STOP — métriques H2.3 en attente de l'annotation.**

---

## 20. Suppression des attributs protégés avant analyse (approuvé 2026-12-15, point 1 des Décisions)

Remplacement du reporting `protected_attributes_detected` (introduit en `165f48c` sans approbation explicite de l'exposition des catégories) par une **suppression avant analyse** :

- `matcher.strip_protected_attribute_mentions` : motifs fragmentaires étroits (labels âge/date de naissance/nationalité/photo) appliqués au texte neutralisé **avant** scoring et extraction structurée ; jamais de suppression de ligne professionnelle entière.
- Scorer : un seul message fixe « informations personnelles non professionnelles ignorées » dans les limitations quand une suppression a eu lieu ; champ supprimé du schéma AI, du zod backend et de l'affichage recruteur. Compatibilité : les anciens payloads restent acceptés (zod ignore le champ devenu inconnu ; les nouveaux champs optionnels restent optionnels).
- **Tests d'abord** : `test_protected_stripping.py` (6 tests : « 5 ans d'expérience », « plus de 10 years of experience », « company founded 20 years ago », « photo editing », « Photoshop », « nationality verification », DOB proche des dates d'expérience) — rouge avant implémentation (ImportError), vert après. Invariance contrefactuelle inchangée (seules les 3 assertions de catégories remplacées par le message neutre).
- **Corpus 200 avant/après** (mêmes paramètres) : compétences P 1,0/R 0,9928/F1 0,9964, FP 0, négation FP 0, éducation 200/200, expérience 139/141 MAE 0,004, preuves 1117/1117, déterminisme 200/200, injection Δ 0 — **tout identique**. Golden re-gelés (diff limité au champ supprimé + limitation neutralisée sur 8 items, scores inchangés).
- **Honnêteté documentaire** (`AI_SCORING.md`, `DATA_GOVERNANCE.md`) : le recruteur voit toujours le PDF d'origine ; la suppression protège uniquement le calcul.
- Suites complètes : AI **188 passed**, eval **37 passed**, backend **235 passed** + tsc 0, frontend tsc 0 + 4 tests + build OK.

---

## 21. Décisions opérateur 2026-12-15 — sécurité dépôt, rappel de suppression, fenêtre unique, annotation

- **Audit sécurité du script de smoke** (commité par erreur dans `c921d56`, désuivi en `f1849db`, contenu jamais affiché — motifs seuls) : `password` oui (lignes 21, 217, 218, 223, 226, 248, 252), `secret` oui (ligne 14, commentaire), `token` oui (89–91, parsing cookie), `key` oui (12, 164–166, références à la variable d'environnement), `bearer` **non**, URL de BDD **non**, emails oui (219–220, domaines synthétiques `.invalid`), URLs http oui (11, 23, 25, 194 : hôte public du service AI déjà documenté + localhost). **Jugement** : aucune valeur de secret réel — mot de passe synthétique de comptes de test jetables sur base locale, aucun credential, aucune chaîne de connexion. **Poussée** : `feature/ai-quality` sans upstream, seul `origin/main` existe (= `main` local `94f689d`) → le blob n'a jamais quitté la machine. Marche à suivre si un vrai secret était trouvé (non appliquée, non requise ici) : rotation du credential d'abord, réécriture d'historique seulement avec accord explicite.
- **Rappel de suppression des informations personnelles** : jeu dédié `test_protected_stripping_recall.py` (36 formulations FR/EN/AR : en-tête, ligne seule, dans une phrase, tableau, deux colonnes ; familles/situation incluses). Avant amélioration : **misses FR 14/17, EN 9/13, AR 6/6 (29/36), faux positifs 0/13**. Après motifs élargis justifiés par ces échecs (détections né(e)/born datés, détextes, statut familial, sexe/genre étiquetés, permis, photo nue, « ans » nu gardé) : **0 miss, 0 faux positif** ; corpus 200 toujours identique (skills/éducation/expérience/preuves/déterminisme) ; golden inchangés (pas de re-gel). Invariance contrefactuelle verte ; le **nom n'influence ni le score ni le matching** (suite fairness : variantes de noms EN/FR/multi-culturelles, signatures identiques). Commit `9195d71`.
- **Déploiement : voie « fenêtre unique » retenue** (expand/contract écarté). `docs/DEPLOYMENT_RUNBOOK.md` §8–§14 : vérification/désactivation Auto-Deploy des deux services (même dépôt/branche → une fusion peut tout déclencher), migration par `prisma migrate deploy` dans la commande de démarrage du backend (écart migration→prêt documenté), sauvegarde Neon juste avant (rétention du plan **à vérifier par l'opérateur dans la console**), checklists avant/après, matrice de retour arrière (réversible avant migration ; après, retour à l'ancien backend impossible sans déduplication + restauration de l'unicité), stratégie de fusion (`feature/ai-baseline` → `main`, puis `feature/ai-quality` → `main`, merges ordinaires, 38 commits et 127 fichiers listés au runbook), commandes console Neon exactes (structure/comptages uniquement — une branche Neon contient des données réelles, aucune ligne personnelle lue).
- **CV réel** : l'opérateur a renommé le fichier déposé et remplit l'annotation — **non lu** (protocole §2 respecté). Squelettes d'annotation pour 3 offres + modèle de manifeste dans `eval/annotation_templates/` (`d8598a5`).

### Blocages restants et ce que l'opérateur doit fournir

1. **MATCH ou MISMATCH** des clés déployées (séparément, booléen seul) — puis alignement de la clé locale backend avant toute tentative `/analyze` n°4.
2. **Relevés Dashboard Render** : commits déployés AI/backend, `STORAGE_DRIVER` effectif, état Auto-Deploy des deux services.
3. **Branche Neon de répétition** (structure/comptages) puis **branche de sauvegarde** pré-migration ; durée de rétention du plan relevée dans la console.
4. **Annotation + manifeste** du/des CV déposés dans `eval/private/` (renommage technique fait ; anonymisation attestée dans le manifeste).
5. **Accords explicites séparés** : fusion/push, fenêtre de déploiement, migration production. Aucun n'est donné à ce jour.

**STOP — aucun déploiement, aucune migration, aucun push.**

---

## 22. Implémentation pointe IA (2026-12-15, mission complète autorisée, NON committée)

Mission d'implémentation complète exécutée sans checkpoint d'approbation routinière, dans les bornes (aucun commit/push/merge/déploiement/migration prod). Détail : `docs/CV_AI_IMPLEMENTATION_FINAL_REPORT.md`.

- **Baseline avant modification** : AI 192 passed, eval 37 passed, golden OK ; backend/frontend verts les 2026-12-14/15 sur le même code.
- **Analyse de description d'offre** : nouvel extracteur déterministe FR/EN (`analyzer/job_description.py` : titre, séniorité, domaine, compétences requises/préférées par zones de préférence, certifications, langues, années min. chiffrées+lettres, éducation, responsabilités — chaque item avec extrait-preuve) + endpoint `POST /analyze-job-description` (clé interne) + proxy recruteur `POST /api/jobs/parse-description` ; brouillon relu en UI, jamais obligatoire automatiquement.
- **Domaines professionnels** : nouveau `analyzer/domains.py` (16 domaines) ; profils candidats multi-domaines par preuves sectionnées (rôles>projets>éducation/certs>déclaré), domaine cible de l'offre, phrase d'alignement, contextes d'usage par compétence. Affichage uniquement — **zéro impact score**.
- **Expérience approfondie** : responsabilités par rôle (puces), `employment_type` (marqueurs explicites, défaut `unknown`), `management_evidence`, `career_progression` (indices de séniorité depuis les titres uniquement).
- **Contradictions** : compétence à la fois affirmée et niée → `CONFLICTING_EVIDENCE` (0 point, les deux extraits affichés) ; chevauchements d'emploi ≥ ~1 an signalés sans pénalité ; preuves négatives seules restent NO_EVIDENCE (jamais contradiction). Conflits éducation : non implémentés.
- **Catégories de preuve** : DECLARED/PROJECT_DEMONSTRATED/EXPERIENCE_DEMONSTRATED/NOT_VERIFIABLE dérivées du `kind` existant (affichage seul).
- **Certifications/langues de l'offre** : champs Job additifs + migration `20261215120000_job_criteria` (appliquée uniquement à la base de test locale via les suites) ; lignes de rapport zéro point (scores prouvés identiques par test).
- **Relations de responsabilités** : chevauchement de mots-clés déterministe offre↔puces du CV, étiqueté `related` — **pas** de matching sémantique.
- **Comparaison classée** : bouton « Rank by score » explicite (tri par score existant uniquement), avertissement si versions/poids de scoring diffèrent, jamais d'acceptation/rejet automatique.
- **Corpus 200** : précision 1,0 inchangée ; rappel 0,9928→0,9831 limité à 4 items synthétiques (`eval_180/185/190/195`) où le générateur affirme **et** nie la même compétence — sémantique de contradiction volontaire, documentée ; éducation 200/200, expérience 139/141, preuves 1117/1117, déterminisme 200/200 inchangés. Golden re-gelés justifiés (20 premiers scores identiques).
- **Suites après** : AI **205 passed**, eval **37 passed** + golden OK, backend **238 passed** (run complet propre après un flake transitoire de hook isolé puis vert), frontend tsc 0 + 4 tests + build OK ; Prisma validate OK.
- **Non implémenté** : matching sémantique/embeddings/LLM (porte Phase 9), support analytique arabe (détection FR/EN uniquement ; étiquettes de suppression AR seulement), DOCX produit (adaptateur éval seulement), OCR, statut asynchrone, niveaux de proficience (rejetés par conception), validation sur CV réels (annotation opérateur en cours, fichier non lu).

**STOP — implémentation livrée dans l'arbre de travail local, rien committé/poussé/déployé.**

---

## 23. H2.3 annoté — premier run réel complet (2026-12-15)

Après correction des noms de fichiers (`cv_001.pdf` + `cv_001.annotation.json`, doubles extensions corrigées par renommage mécanique) : adaptateur `items=1 fr=1 annotations=1/1`, harnais complet (`docs/H2_3_RUN_2.md`, métriques agrégées uniquement, aucun contenu lu).

- Compétences FR : précision/rappel/F1 **1,0** (TP 2, TN 2, FP/FN 0) — échantillon minuscule (n=1).
- Éducation : **0/1** conforme (attendu `matched`, obtenu `partial`).
- Expérience : **0 détectée** malgré des années pertinentes annotées (>0) — l'extraction des dates/pertinence échoue sur ce document réel ; cause non diagnostiquable sans lire le CV (protocole) : formats de dates ou job dérivé sans titre sont les hypothèses génériques.
- Qualité documentaire OK (1,0), preuves 5/5 sous-chaînes exactes, déterminisme 1/1, score 38 (couverture partielle 0,75 — expérience non vérifiée), latence 245 ms sur ce seul échantillon.
- Lecture honnête : la chaîne annotée fonctionne de bout en bout ; deux défauts réels émergent (sous-confirmation éducation, non-détection expérience) invisibles sur le corpus synthétique. Aucun seuil H2.3 ne peut être validé à n=1.

**STOP — diagnostic des deux manques via faits de format fournis par l'opérateur (ou extrait diagnostique consenti), puis correctifs ciblés avec tests.**

---

## 24. H2.3 run 3 — annotation complétée (2026-12-15)

Annotation complétée par l'opérateur et correctement appariée (`cv_001.pdf` ↔ `cv_001.annotation.json`, `annotations=1/1`, FR) — `docs/H2_3_RUN_3.md`, agrégats uniquement :

- Compétences : précision **1,0** (FP 0) mais rappel **0,333** (2 TP / 4 FN sur 6 présentes annotées, 0 absente annotée) — le moteur ne retrouve que 2 des 6 compétences déclarées présentes sur ce document réel.
- Expérience : **détectée cette fois** (années pertinentes trouvées dès que le job dérivé porte les 6 compétences comme mots-clés de pertinence), mais `relevant_years` annoté = 0 → taux/MAE non calculables.
- Éducation : toujours `partial` vs attendu `matched` (0/1). Qualité OK, preuves 6/6, score 27, couverture complète 1,0, latence 287 ms (n=1).
- Lecture : l'annotation complète révèle un vrai manque de rappel du matching sur texte réel (invisible sur corpus synthétique) ; faits de forme demandés à l'opérateur (où/comment les compétences sont écrites, sans contenu) pour diagnostic ciblé.

**STOP — en attente : valeur `relevant_years` réelle + faits de forme des compétences, puis diagnostic sur fixtures synthétiques équivalentes.**

---

## 27. Rapport sur la dernière analyse affichée dans l'application (2026-12-15)

Analyse de la copie de panneau fournie par l'opérateur (score **23/100**, poste maintenance industrielle, CV FR) — `docs/LAST_ANALYSIS_REPORT.md` (non committé) :

- **Arithmétique vérifiée** : 0 (compétences `null`, 0/0) + 33×0,25 + 100×0,15 = 23,25 → 23 ✓ ; statuts, preuves paginées et question d'entretien conformes.
- **D1 (haute)** : la formation « MATCH 100 » repose sur un **titre de poste** cité comme preuve de diplôme (fallback de mots-clés génériques, `matcher.py:1457`) — impact estimé ≈8/100 si rejetée.
- **D2 (moyenne)** : rôles fusionnés dans l'affichage structuré — cause code vérifiée : le découpage (`matcher.py:1428`) ne reconnaît que les plages d'années, pas les formats mois des en-têtes réels ; le scoring, lui, scinde correctement.
- **D3 (moyenne)** : six domaines « strong » survendiqués (toute touche de rôle = strong, seuils absents).
- **D4 (faible)** : « Confidence HIGH · Coverage 100 % » exact au sens des composantes applicables mais trompeur sans qualification « hors non-spécifiées ».
- Correctifs recommandés (non appliqués) : provenance formation exigée, découpage aligné année+mois, seuils de force des domaines, qualification d'affichage — chacun avec fixture rouge→vert + corpus/golden.

**STOP — rapport livré ; correctifs en attente d'accord explicite.**

---

## 28. Correction opérationnelle V2 des 4 défauts de la dernière analyse (2026-12-15)

Mission d'exécution complète (sans approval routinière) livrant les 4 correctifs du §27, invariants de scoring intacts, **committée localement sur `feature/ai-quality` uniquement** (aucun push/merge/déploiement, Phase 8) :

- **Baseline reproduite** : le CV déposé (`cv_001.pdf`, SHA-256 tronqué `812CF4B4…`) ré-analysé localement avec l'offre reconstituée du panneau reproduit **23/100**, éducation MATCH sur une ligne de titre, 1 rôle fusionné, 6 domaines strong, confiance HIGH — les 4 défauts à l'identique (mesures détaillées au rapport §Correction outcome).
- **A. Éducation par provenance** : les preuves ne comptent que depuis les sections éducation/certification (ou, sans sections dans le document, par mots-clés diplôme explicites) ; un titre de poste ne produit plus jamais un MATCH éducation ; les certifications donnent au plus `partial` pour une exigence de diplôme. `matcher.py` (`_education_spans`, `extract_education_evidence` réécrit).
- **B. Segmentation des rôles** : le découpage reconnaît les plages année **et mois** (FR/EN, « Jan 2026 – Avr 2026 », « Fév 2020 – Fév 2022 ») + en-têtes avec séparateur après puces ; sur le CV réel : 4 rôles séparés (Alfa en `insufficient_info`, dates absentes du bloc extrait — non inventées) ; les chevauchements restent fusionnés côté scoring (pas de double comptage).
- **C. Seuils de domaines** : STRONG exige un score accumulé ≥5 en expérience (ou ≥6 multi-sources) ; un mot-context isolé (« sécurité ») ne produit plus que weak/moderate ; sur le CV réel : 1 seul strong (Industrial Maintenance), Cybersecurity weak.
- **D. Confiance/couverture qualifiées** : nouveaux champs `applicable_components` / `not_applicable_components` ; HIGH plafonnée à MEDIUM dès qu'une composante est NOT_APPLICABLE ; sémantique de calcul sinon inchangée.
- **Non-régression** : corpus 200 strictement identique avant/après (skills P 1,0/R 0,9831, éducation 200/200, expérience 139/141) ; golden premier-20 scores identiques, re-gel justifié au manifest ; suites : AI **236 passed** (+18 tests V2 rouge→vert), eval **38 passed**, backend **238 passed** + tsc 0, frontend tsc 0 + 4 tests + build OK.

**STOP — correction committée localement ; aucun push/merge/déploiement/migration production.**

---

## 29. Post-déploiement — seconde analyse production (23/100, corrections présentes)

Après push `main` (`6dc9cbd`, incluant la correction V2 `0b7913d` déployée via AutoDeploy — sondes 401 sur les nouveaux endpoints), l'opérateur a fourni le nouveau panneau pour le même candidat/poste (`docs/POST_DEPLOY_ANALYSIS_REPORT.md`) :

- Score inchangé **23/100** (même arithmétique), mais éducation désormais prouvée par la ligne diplôme réelle en section éducation (plus le titre de poste), rôles séparés en **4 blocs** avec responsabilités/type `freelance`/management affichés, domaines reclassés (1 strong, Cybersecurity moderate), confiance **MEDIUM** plafonnée avec ligne « Not applicable: required skills » explicite.
- Résidu honnête : les dates du rôle Alfa restent absentes du texte extrait de son bloc (`insufficient_info`) — si elles étaient extraites et pertinentes, l'expérience dépasserait le seuil Mid (scénario arithmétique ≈40, non mesuré).
- Aucun commit de code dans cette passe ; rapport + §29 non poussés à ce stade (attente d'instruction). Le déploiement prod reste celui du push `6dc9cbd`.

Précision d'audit de complétude (2026-12-15, `CV_AI_REAL_VALIDATION_REPORT.md` V4) : statut H2.4 **BLOCKED — INSUFFICIENT DATASET (n=0 valide, 1 déposé)**. Remédiation exacte requise : (1) extraits réels traçables ≤80 caractères à la place des placeholders ; (2) consentement documenté ; (3) `MANIFEST.md` ; (4) retrait des identifiants personnels du contenu PDF ; (5) retrait des métadonnées identifiantes, champ **Author** inclus ; (6) `relevant_years` réel ; (7) seuil ≥10 CV valides (≥5 FR + ≥5 EN) — si `cv_001` remédié et accepté : **9 supplémentaires (4 FR + 5 EN)**, sinon **10 (5 FR + 5 EN)**. Les CV déposés/exclus/malformés/incohérents/bloqués ne comptent jamais comme valides.

---

## 26. H2.4 validation réelle — dataset insuffisant, CV bloqué (2026-12-15)

Exécution du protocole H2.4 strict (`docs/CV_AI_REAL_VALIDATION_REPORT.md`, métriques agrégées uniquement, aucun contenu lu/affiché) :

- **Inventaire** : 1 PDF + 1 annotation (`cv_001`), FR=1, EN=0. Aucun doublon.
- **Validation d'annotation** : **0 MALFORMED** (JSON/types/énums valides, `relevant_years=0` valide) ; **INCONSISTENT** : les 6 extraits sont encore les placeholders du squelette (0/6 traçables dans le PDF) ; chevauchements d'étiquettes : aucun ; langue annotée/détectée : `fr`/`fr` concordantes.
- **Consentement/anonymisation : BLOCKED — NOT VERIFIED** : champ `consent` absent, pas de `MANIFEST.md`, métadonnée PDF `/Author` présente, détection automatisée : 1 motif email + 1 motif téléphone dans le texte (comptages seuls). CV exclu de l'évaluation officielle.
- **Gate** : `INSUFFICIENT DATASET — n=0 valid (1 deposited), FR=0, EN=0` ; requis ≥10 valides (5 FR + 5 EN) → manque 9 (avec remédiation de cv_001) ou 10. Aucun doublon ni synthétique substitué.
- **Métriques officielles** : P/R/F1 **NOT MEASURABLE** (0 valide) ; cibles P≥0,90/R≥0,85 **NOT REACHED (non mesuré)**. Diagnostic antérieur sur le CV bloqué (non-validation) : P 1,0 / R 0,833 / F1 0,909, éducation partielle, expérience détectée avec gold=0.
- **Dimensions non mesurables** : catégories de preuve (aucune étiquette annotée), contradictions (aucun cas annoté positif+négatif), MAE expérience (gold=0).

**STOP — remédiation opérateur requise (extraits réels, consent+MANIFEST, retrait identifiants/métadonnées, `relevant_years` réel, ≥9 CV valides supplémentaires) avant toute mesure H2.4 officielle.**

---

## 25. Correction déterministe du matching — rappel réel 0,333 → 0,833 (2026-12-15)

Mission « deterministic matching correction » exécutée sans LLM/embeddings, formule et poids inchangés (détail : `docs/CV_AI_DETERMINISTIC_MATCHING_CORRECTION_REPORT.md`, non committé).

- **4 manquées identifiées par noms** (annotation lue sur instruction, aucun extrait recopié) : `maintenance corrective` (phrase non adjacente), `diagnostic des pannes` (phrase présente rejetée par le score de contexte), `électricité industrielle` (variante grammaticale + coupure de ligne), `automatisme industriel` (jetons jamais co-occurrents à portée sûre — reste manquée, honnêtement).
- **Correctifs** : fenêtre de jetons ordonnés (flux aplati, écart ≤4, jamais à travers une frontière de paragraphe) pour les compétences multi-mots uniquement ; plancher multi-mots pour phrases exactes en section expérience/projet ; verbes d'usage comparés en texte sans accents (les lignes FR n'échouent plus) ; frontière finale excluant `+`/`#` (le « C » nu ne matche plus « C++ »/« C# ») ; `matching_method` exact/alias/window + catégories `NEGATED`/`CONFLICTING` tracées. Aucun fuzzy matching (choix documenté).
- **Double extension** : aucun code n'ajoute `.pdf` (vérifié par recherche) — cause = renommage manuel avec extensions masquées ; l'adaptateur tolère désormais les suffixes répétés et `.PDF`, appariement testé.
- **Résultats** : CV réel annoté — précision 1,0 inchangée, rappel 0,333→**0,833** (TP 2→5), F1 0,909, preuves 11/11, score 27→57 ; corpus synthétique 200 **strictement identique** avant/après (P 1,0/R 0,9831, éducation 200/200, expérience 139/141) ; golden premier-20 scores identiques, diff vide. Rappel réel encore sous le seuil 0,85 à n=1 — non claimé comme atteint.
- **Suites rejouées** : AI **218 passed** (+13 correction), eval **38 passed** + golden OK, backend **238 passed** (rerun propre après un flake transitoire), frontend tsc/tests/build verts (inchangé dans cette mission).

**STOP — correction livrée dans l'arbre de travail, rien committé/poussé/déployé ; validation générale toujours bloquée par la taille d'échantillon.**
