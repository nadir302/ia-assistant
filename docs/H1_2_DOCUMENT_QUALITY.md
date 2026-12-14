# H1.2 — Qualité documentaire

| Champ | Valeur |
|---|---|
| Phase | **H1.2 — qualité documentaire** |
| Date d'exécution | 2026-12-14 |
| Branche | `feature/ai-quality` |
| Commit | `feat(h1.2): add document quality assessment` |
| Formule de score modifiée | **Aucune** (prouvé par comparaison au baseline H1.1) |
| Migration Prisma | **Aucune** |
| Dépendance ajoutée | **Aucune** |
| Appel réseau | **Aucun** |
| Preuve machine | `eval/baseline/h1_2_baseline.json`, `eval/golden/` (re-gelés) |

> Autorisation : « continue » de l'opérateur après la demande explicite pour H1.2.

---

## 1. Objectif

Mesurer la fiabilité du texte extrait **avant** l'analyse, attacher ce diagnostic
à chaque résultat, et refuser l'analyse lorsque le texte ne peut pas supporter
un score dependable — sans toucher à la formule de score (H2).

## 2. Conception

Nouveau module pur `ai-service/analyzer/quality.py` :

- `compute_signals(text, num_pages)` : signaux mesurables, sans logique de statut ;
- `assess_document_quality(text, num_pages)` : seuils + statut + codes de raison.

Signaux renvoyés dans `document_quality` (schéma additif) :

| Signal | Définition |
|---|---|
| `status` | `OK` / `LIMITED` / `UNRELIABLE` |
| `reasons` | codes ci-dessous, déterministes et ordonnés |
| `total_chars` | caractères du texte émondé |
| `word_count` | nombre de mots |
| `pages` | pages du PDF si connues (`null` sinon) |
| `chars_per_page` | `total_chars / pages` si connues, sinon `null` |
| `replacement_ratio` | part de caractères `�` (U+FFFD) |
| `duplication_ratio` | `1 − lignes_uniques / lignes_non_vides` |
| `avg_line_chars` | caractères par ligne non vide |

Codes de raison : `TEXT_TOO_SHORT`, `HIGH_REPLACEMENT_RATIO`, `HIGH_DUPLICATION`
(→ `UNRELIABLE`) ; `SHORT_TEXT`, `REPLACEMENT_CHARS_PRESENT`,
`MODERATE_DUPLICATION`, `LOW_CHARS_PER_PAGE`, `FRAGMENTED_TEXT` (→ `LIMITED`).

### Seuils et calibrage

Les seuils ont été calibrés sur le corpus H1.1 (60 CV : 405–646 caractères,
0 caractère de remplacement, duplication 0,0) et sur les fixtures existantes
(plus courte fixture réelle : 202 caractères / 30 mots, `WEAK_CV`, qui doit
continuer à être analysée) :

- `UNRELIABLE` si texte < `MIN_TEXT_CHARS` (80, seuil déjà utilisé par
  l'extracteur), ratio de remplacement > 2 %, ou duplication ≥ 0,60 sur ≥ 10 lignes ;
- `LIMITED` si texte < 250 caractères, présence de `�`, duplication ≥ 0,35,
  < 200 caractères/page, ou lignes fragmentées (moyenne < 8 car./ligne sur ≥ 10 lignes).

Conséquence assumée : une fixture très courte type `WEAK_CV` (202 car.) est
`LIMITED/SHORT_TEXT` mais reste analysée (HTTP 200).

## 3. Intégration

| Point | Changement |
|---|---|
| `analyzer/quality.py` | nouveau module pur |
| `analyzer/schemas.py` | modèle `DocumentQuality` + champ additif `AnalysisResult.document_quality` (optionnel au niveau schéma, toujours rempli par le scorer) |
| `scorer.py` | `analyze_cv_text(text, job, num_pages=None)` ; qualité évaluée sur le texte **brut** avant désinfection ; `LIMITED`/`UNRELIABLE` ajoutés aux `limitations` (+ résumé si non `OK`) |
| `app.py` | passe `extraction.pages` au scorer ; **`UNRELIABLE` → HTTP 422 `DOCUMENT_UNRELIABLE`** avec message, codes et signaux |
| `backend/src/routes/applications.ts` | champ `document_quality` ajouté au zod (`.optional()`) → persisté dans `AIAnalysis.analysis` (Json), **sans migration** ; le 422 est déjà transmis tel quel par le backend |
| `eval/metrics.py` + `eval/harness.py` | métrique `document_quality_metrics`, agrégat `summary.document_quality`, `pages` transmis sur les sous-ensembles PDF |
| `ANALYSIS_VERSION` | **inchangé (`1.0`)** : changement additif compatible ; un test existant assert cette valeur |

Comportements préservés : un PDF scanné/vide reste refusé en amont par
l'extracteur (`NO_TEXT_EXTRACTED`, 422) ; `LIMITED` n'empêche jamais l'analyse ;
le frontend n'est pas modifié (champ ignoré).

## 4. Mesure avant/après (exigence H1)

Comparaison du run candidat H1.2 avec le baseline H1.1 gelé
(`git show HEAD:eval/baseline/h1_1_baseline.json`) :

| Section | Résultat |
|---|---|
| `skills`, `skills_by_lang`, `skills_by_fit` | **identiques** (130/45/0/105, P 0,7429, R 1,0, F1 0,8525) |
| `evidence`, `education`, `experience`, `injection`, `determinism`, `scores*` | **identiques** |
| `extraction`, `layouts` | identiques hors champs de timing (`elapsed_ms`) |
| `document_quality` (nouveau) | **60/60 `OK`**, 0 `LIMITED`, 0 `UNRELIABLE`, aucun motif |
| Corpus SHA-256 | inchangé (`f5bf6ad5…74692bb61`) |
| Durées | bruit d'exécution (≈ +0,2 ms de moyenne, dans la variabilité relevée en H1.1) |

**Re-baseline explicite** : les 20 golden ont été re-gelés ; leur diff est
strictement additif (bloc `document_quality` de 11 lignes par fichier, aucune
autre clé modifiée — vérifié par `git diff`). Le nouveau baseline de référence
est `eval/baseline/h1_2_baseline.json` ; `h1_1_baseline.json` est conservé.

## 5. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` ai-service (complet) | **50 passed** (35 existants + 15 nouveaux `test_document_quality.py`) | VERIFIED |
| `pytest eval` | **27 passed** (26 + 1 assertion qualité dans les tests harnais) | VERIFIED |
| `--check-golden` après re-gel | **OK (20 items)** | VERIFIED |
| Backend `tsc --noEmit` | exit 0 | VERIFIED |
| Backend tests ciblés (`applications`, `applications.phase10`, `ai.integration`) | **27 passed** (mocks sans le nouveau champ : `.optional()` confirmé en runtime) | VERIFIED |
| Scores inchangés vs H1.1 | comparaison automatisée des sections ci-dessus | VERIFIED |

Couverture nouvelle : seuils purs (vide, court, `�` faible/fort, duplication
modérée/forte, caractères/page, fragmentation, pages inconnues), intégration
scorer (`OK`/`LIMITED`/`UNRELIABLE` + limitations/résumé), HTTP 200 avec
`document_quality`, et refus HTTP 422 `DOCUMENT_UNRELIABLE` sur PDF dupliqué.

## 6. Limites

1. Corpus synthétique propre : les 60/60 `OK` ne prouvent pas le comportement sur
   CV réels bruités — aucun CV réel n'a encore été fourni.
2. La duplication se mesure sur des lignes exactes ; une duplication paraphrasée
   ou par blocs réordonnés n'est pas détectée.
3. `chars_per_page` dépend du nombre de pages de l'extracteur ; sur le chemin
   texte direct du harnais il vaut `null` (honnête, jamais 0 inventé).
4. Les seuils sont des heuristiques calibrées sur corpus/fixtures, pas des
   propriétés universelles ; revoir après réception de CV réels.

## 7. Prochaine étape

Ordre H1 prévu : **H1.4** (négation + formation « in progress ») — les défauts
mesurés en H1.1 (45 FP de négation, 6 FP de formation) restent ouverts.

**STOP — aucune correction H1.4 n'est lancée sans autorisation explicite.**
