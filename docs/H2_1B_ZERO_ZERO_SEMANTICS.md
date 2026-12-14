# H2.1b — Sémantique du cas 0/0 (décisions D1/D2 appliquées)

| Champ | Valeur |
|---|---|
| Phase | **H2.1b — 0/0 semantics** |
| Date d'exécution | 2026-12-14 |
| Décisions opérateur | **D1 : composante `null`, sans renormalisation. D2 : non (plafond conservé)** |
| Commit | `fix(h2.1b): null required-skills component when unspecified (D1)` |
| Formule hors cas 0/0 | **Inchangée** (poids 60/25/15, bonus, pas de renormalisation) |
| Golden | **Inchangés** (aucun job du corpus n'est en 0/0 — vérifié sans re-gel) |
| Déploiement | **Aucun** (auth déployée toujours UNVERIFIED) |

---

## 1. Changement (une sémantique, une ligne de logique)

Avant : `required_skills` vide dans l'offre → composante **100**
(score 60 sans aucun contenu pertinent — problème I1 du plan H2).

Après (D1) : composante **`null`** (non applicable, cohérente avec le statut
`unspecified` de H2.1a), contribuant 0 point, **sans renormalisation** des
autres composantes (D2 = non : les composantes spécifiées mais non vérifiées
conservent leur plafond, la couverture H2.1a les rend visibles).

Sondes avant/après (verrouillées par tests) :

| Cas | Avant | Après |
|---|---|---|
| 0/0 complet (aucun requis, exp/éducation non spécifiées) | 60 | **0** |
| 0/0 + éducation matchée | 75 | **15** |
| Préférées matchées seules (2) | 62 | **2** (bonus seul) |
| 0/0 + éducation + 2 préférées | — | **17** (15 + bonus 2) |
| Requis non matchés, reste non spécifié | 0 | 0 (inchangé) |
| Requis non matchés + éducation matchée | 15 | 15 (inchangé) |

## 2. Impact corpus et golden

Aucun des 200 jobs du corpus n'est en 0/0 (tous spécifient des compétences
requises) : **toutes les sections de métriques sont identiques** au baseline
H2.1a (comparaison automatisée hors timings) et les 20 golden passent
`--check-golden` **sans re-gel** — les sorties des items golden sont inchangées
octet pour octet. Nouveau baseline : `eval/baseline/h2_1b_baseline.json`
(mêmes métriques, horodatage propre).

## 3. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` ai-service | **146 passed** (145 + 1 nouveau test 0/0 ; scores sondes mis à jour et verrouillés) | VERIFIED |
| `pytest eval` | **32 passed** | VERIFIED |
| Avant/après vs `h2_1a_baseline.json` | toutes sections **identiques** hors timings | VERIFIED |
| Golden | **OK sans re-gel** | VERIFIED |
| Backend | aucun fichier modifié (zod breakdown déjà nullable) | VERIFIED |

## 4. Fichiers modifiés

| Fichier | Changement |
|---|---|
| `ai-service/scorer.py` | composante requis `null` si aucun requis spécifié (D1) |
| `ai-service/tests/test_score_coverage.py` | scores 0/0 mis à jour (0/15/2) + nouveau cas 0/0+éducation+bonus (17) |
| `eval/baseline/h2_1b_baseline.json` | nouveau baseline (métriques identiques à H2.1a) |
| `docs/H2_1B_ZERO_ZERO_SEMANTICS.md`, `docs/AI_PROJECT_STATE.md` | documentation |

## 5. Suite

D3 (crédit partiel) et D4 (bonus préféré) restent **en attente** ; H2.3
(calibration formation/expérience) reste conditionnée au protocole CV réels.
L'authentification déployée reste UNVERIFIED — rien n'est déployé.

**STOP — aucune implémentation H2.2 sans décision explicite D3/D4.**
