# H2.2 — Crédit partiel (D3) et bonus préféré visible (D4)

| Champ | Valeur |
|---|---|
| Phase | **H2.2 — partial credit & preferred bonus transparency** |
| Date d'exécution | 2026-12-14 |
| Décisions opérateur | **D3 : statu quo (partial = 0 point). D4 : conserver le bonus + le rendre visible** |
| Commit | `feat(h2.2): visible preferred bonus in breakdown, partial stays zero (D3/D4)` |
| Scores | **Inchangés** (sections corpus identiques à H2.1b) |
| Déploiement | **Aucun** (auth déployée toujours UNVERIFIED) |

---

## 1. Changements

- **D3 (statu quo)** : aucun changement de calcul. Une compétence voisine
  evidencée (`partial_matches`) continue de valoir **0 point**, conformément
  au texte explicatif existant (« related but not equivalent… not counted as
  meeting the requirement »). Verrouillé par test (sonde Vue→React = 0).
- **D4 (visible)** : le bonus préféré déjà calculé (+1/compétence préférée
  matchée, plafond **5**) est désormais exposé dans
  `score_breakdown.preferred_bonus` (schéma additif, défaut 0 ; zod backend
  `.optional()`). Le calcul lui-même est inchangé octet pour octet.

## 2. Mesures

Comparaison automatisée candidate vs `h2_1b_baseline.json` : **toutes les
sections identiques** hors timings (skills, preuves, formation, expérience,
injection, extraction, layouts, scores, couverture).

Nouvelle distribution du bonus sur le corpus 200 : **91/200 items** avec
bonus > 0, moyenne 0,765 pt, max **3**, total 153 pts — le plafond de 5
n'est jamais atteint sur le corpus (les offres comptent ≤ 3 préférées et les
CV `strong` en matchent au plus 3). Le bonus est donc borné et désormais
auditable item par item.

## 3. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` ai-service | **152 passed** (146 + 6 nouveaux `test_preferred_bonus.py`) | VERIFIED |
| `pytest eval` | **32 passed** | VERIFIED |
| Avant/après vs `h2_1b_baseline.json` | toutes sections **identiques** hors timings | VERIFIED |
| Golden | re-gelés additifs (champ `preferred_bonus` seul) ; `--check-golden` OK | VERIFIED |
| Backend `tsc` + ciblés | exit 0 ; **27 passed** | VERIFIED |

## 4. Fichiers modifiés

| Fichier | Changement |
|---|---|
| `ai-service/analyzer/schemas.py` | `ScoreBreakdown.preferred_bonus` additif |
| `ai-service/scorer.py` | exposition du bonus déjà calculé (aucun calcul modifié) |
| `ai-service/tests/test_preferred_bonus.py` | nouveau : 6 tests (visibilité, cap, D3 verrouillé) |
| `backend/src/routes/applications.ts` | zod additif `.optional()` |
| `eval/harness.py` | agrégat `preferred_bonus_summary`, note de re-baseline |
| `eval/tests/test_harness.py` | assertion sur l'agrégat |
| `eval/golden/*`, `eval/baseline/h2_2_baseline.json` | re-gel additif justifié |
| `docs/H2_2_PARTIAL_AND_BONUS.md`, `docs/AI_PROJECT_STATE.md` | documentation |

## 5. Suite

H2.3 (calibration des composantes formation/expérience) reste conditionnée
au protocole CV réels anonymisés (autorisation distincte) — aucune valeur de
composante ne change sur la seule base du corpus synthétique.

**STOP — aucune implémentation H2.3 sans autorisation explicite du protocole
CV réels. L'authentification déployée reste UNVERIFIED.**
