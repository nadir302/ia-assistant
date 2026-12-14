# H2.1a — Reporting additif de couverture (aucun changement de score)

| Champ | Valeur |
|---|---|
| Phase | **H2.1a — couverture additive** |
| Date d'exécution | 2026-12-14 |
| Autorisation | « continue » interprété comme poursuite sur l'étape décrite suivante (H2.1a du plan `docs/H2_SCORING_PLAN.md`) — **aucune option D1/D3/D4 tranchée** |
| Commit | `feat(h2.1a): additive score coverage reporting, no score change` |
| Formule / poids / seuils | **Inchangés** (scores verrouillés par tests sondes + sections corpus identiques) |
| Migration / frontend | **Aucune / aucun** (zod backend additif `.optional()`) |
| Déploiement | **Aucun** (auth déployée toujours UNVERIFIED ; travail local de branche) |

---

## 1. Ajout (additif uniquement)

Deux champs dans `AnalysisResult`, toujours remplis par le scorer :

- `component_coverage` : statut par composante —
  `measured` (score numérique produit, y compris 0 mesuré),
  `unverified` (composante spécifiée dans l'offre mais non vérifiée),
  `unspecified` (composante non applicable : aucune compétence requise /
  aucun niveau d'expérience / aucune exigence de formation).
- `score_coverage` : fraction du **poids applicable** effectivement mesuré
  (`null` quand aucune composante n'est applicable — cas 0/0 actuel).

Le dénominateur est le poids des composantes applicables uniquement : un job
sans exigence d'expérience/formation peut donc afficher une couverture de 1,0
sur ses seules compétences. Le score, le breakdown, les poids (60/25/15) et le
bonus préféré sont **strictement inchangés** — y compris le cas 0/0 qui vaut
toujours 60 à ce stade (décision D1 en attente).

Persistance : zod étendu en `.optional()` (backend) → les champs sont conservés
dans `AIAnalysis.analysis` (Json) sans migration ; les anciennes réponses sans
ces champs restent valides. Frontend inchangé (l'UI les ignore).

## 2. Mesures (corpus 200, moteur + reporting)

Sections de métriques **identiques** au baseline H1.6 (comparaison automatisée
hors timings) : skills P 1,0/R 0,9928, négation FP 0/149, formation 200/200,
injection 32/32 Δ 0, preuves 1114/1114, scores distribution inchangée.

Nouvelle distribution `score_coverage` :

| Couverture | Items |
|---|---|
| pleine (1,0) | 132 |
| partielle (0 < c < 1) | 68 |
| nulle (0) | 0 |
| non applicable (`null`) | 0 |
| moyenne (sur valeurs numériques) | 0,9163 |

Composantes non vérifiées : expérience **64** (63 + 1 combinée aux motifs du
baseline — rôles non pertinents, formats/fragmentés/garblés de H1.6),
formation **5**. Le `null` silencieux de H1 (I2/I3 du plan) est désormais
lisible sans changer aucun nombre.

## 3. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` ai-service | **145 passed** (138 + 7 nouveaux `test_score_coverage.py`, scores sondes verrouillés 60/75/0/15/62) | VERIFIED |
| `pytest eval` | **32 passed** | VERIFIED |
| Avant/après vs `h1_6_baseline.json` | toutes sections **identiques** hors timings ; seul `score_coverage_summary` s'ajoute | VERIFIED |
| Golden | re-gelés additifs (2 champs) ; `--check-golden` OK | VERIFIED |
| Backend `tsc` + tests ciblés | exit 0 ; **27 passed** | VERIFIED |
| Formule | diff limité au calcul du reporting ; lignes `WEIGHTS`/`raw_score`/`final_score`/bonus inchangées | VERIFIED |

Observation collatérale (préexistante, non traitée ici) : le titre
« Frontend Engineer » alimente le mot-clé `engineer` des exigences bachelor —
une formation peut ainsi être « matchée » sur un titre de poste. Hors périmètre
H2.1a (matching H1.4 gelé) ; à confronter au protocole CV réels.

## 4. Fichiers modifiés

| Fichier | Changement |
|---|---|
| `ai-service/analyzer/schemas.py` | champs additifs `score_coverage`, `component_coverage` |
| `ai-service/scorer.py` | calcul de couverture (reporting seul) |
| `ai-service/tests/test_score_coverage.py` | nouveau : 7 tests |
| `backend/src/routes/applications.ts` | zod additif `.optional()` |
| `eval/harness.py` | agrégat `score_coverage_summary`, note de re-baseline |
| `eval/tests/test_harness.py` | assertions couverture sur le slice |
| `eval/golden/*`, `eval/baseline/h2_1a_baseline.json` | re-gel additif justifié |
| `docs/H2_1A_COVERAGE_REPORTING.md`, `docs/AI_PROJECT_STATE.md` | documentation |

## 5. Suite — décisions toujours en attente

D1 (0/0 : `null` sec vs renormalisé), D3 (crédit partiel), D4 (bonus préféré)
restent **non tranchées** ; D2 est partiellement honorée (reporting d'abord).
Aucune renormalisation n'est appliquée.

**STOP — aucune implémentation H2.1b (sémantique 0/0) sans approbation
explicite de D1/D2. L'authentification déployée reste UNVERIFIED et aucun
CV réel n'a été validé.**
