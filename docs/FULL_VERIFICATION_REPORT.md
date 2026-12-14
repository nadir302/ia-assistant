# Vérification de l'implémentation complète — résultats (2026-12-14)

| Champ | Valeur |
|---|---|
| Objet | Tester l'implémentation complète (`8baef62`) sur autorisation explicite « tester » |
| Périmètre | Tests locaux uniquement — **aucun `/analyze` déployé**, aucun déploiement |
| Commit de vérification | `test(full): verify full implementation, fix fragmented-fallback relevance` |

---

## 1. Batterie exécutée — résultats réels

| Suite | Résultat |
|---|---|
| Service AI (`pytest` complet) | **161 passed** (152 existants + 9 nouveaux `test_full_features.py`) |
| Harnais d'évaluation (`pytest eval`) | **35 passed** |
| Golden | **OK (20 items)** après re-gel justifié §2 |
| Backend typecheck + Vitest complet | tsc exit 0 ; **218 passed** (19 fichiers, dont `storage.test.ts` 10/10 avec le stockage unifié) |
| Frontend tests + typecheck + build | **4 passed** ; tsc exit 0 ; build Next.js **succès** |
| Corpus 200 (run complet) | déterminisme **200/200** ; voir §2 pour les deltas |

## 2. Deltas du corpus 200 vs baseline H2.2 (tous justifiés, mesurés)

Skills inchangés en métriques principales (P 1,0 · R 0,9928 · F1 0,9964 ;
FP 0 ; FN 3 tiny inchangés ; négation FP 0/149). Formation 200/200,
injection 32/32 (Δ 0), preuves 1117/1117 sous-chaînes (3 de plus :
les 2 nouveaux partials `eval_082`/`eval_098` react-native→react, honnêtes).

Expérience : détectées **135 → 139/141**, erreur absolue moyenne 0,004 an.
Seuls **4 scores changent**, tous par les chemins d'amélioration voulus :

| Item | Avant | Après | Mécanisme |
|---|---|---|---|
| `eval_122` (fragmenté) | 30 | 55 | fallback texte joint : expérience restaurée (None→100) |
| `eval_132` (fragmenté) | 78 | 100 | idem |
| `eval_137` (fragmenté) | 61 | 86 | idem |
| `eval_178` (format `Jan 2025 - Dec 2025`) | 27 | 29 | plage mensuelle détectée (0,5 an effectif vs 1 an déclaré) |

Restent non détectées : `eval_128`/`eval_138` (dates garblées elles-mêmes —
irrécupérables par construction). Couverture : 136 pleines / 64 partielles
(moyenne 0,9213). Layouts PDF deux-colonnes : équivalence 14/16 (était 13/16 ;
les écarts restants sont le wrap de dates et le tiny non extractible,
inchangés et documentés en H1.6).

**Défaut trouvé et corrigé pendant la vérification** : la première version du
fallback fragmenté jugeait la pertinence sur la section entière jointe —
un decoy culinaire mentionnant un mot-clé unique (`eval_195`) devenait
« pertinent » (+24 pts à tort). Corrigé avant gel : le fallback exige
≥ 2 mots-clés de compétences requises/préférées **ou** ≥ 1 mot-clé de titre
de poste ; `eval_195` est revenu à son score d'origine (20) et un test dédié
verrouille le cas. Une coquille de formulation des gaps éducation
(double préfixe) a aussi été corrigée avant gel.

**Golden** : re-gelés — champs additifs partout (`detected_language`,
`requirements_report`, `gaps`, `interview_questions`) + changements de scores
des 4 items ci-dessus (hors périmètre golden 0–19 : seul l'additif y figure,
scores des 20 items inchangés — vérifié au diff). Nouveau baseline :
`eval/baseline/full_impl_baseline.json`.

## 3. Ce qui n'est toujours pas testé (et pourquoi)

- **Chaîne déployée `/analyze`** : non exécutée. Prérequis du plan
  (`docs/ANALYZE_TEST_PLAN.md`) non remplis : restitution `MATCH` reçue, mais
  l'alignement de la clé du backend **local** reste à faire par l'opérateur
  (fichiers inchangés) — un essai échouerait en 500 prévisible sans rien
  apprendre de plus que H1.0-F.
- **CV réels** : toujours aucun déposé dans `eval/private/` (vérifié par
  comptage : 0 fichier) — la validation H2.3 reste conditionnée au dépôt.
- **Comportement du stockage unifié en production** : couvert par les tests
  backend locaux (218 verts) ; la preuve terrain reste le test contrôlé
  ci-dessus et les requêtes du pack `CV_SNAPSHOT_EVIDENCE`.

## 4. Fichiers de cette vérification

| Fichier | Nature |
|---|---|
| `ai-service/analyzer/matcher.py` | correctif pertinence du fallback fragmenté |
| `ai-service/scorer.py` | wording des gaps éducation |
| `ai-service/tests/test_full_features.py` | nouveau : 9 tests des fonctions complétées |
| `eval/harness.py` | note de re-baseline |
| `eval/golden/*`, `eval/baseline/full_impl_baseline.json` | re-gel justifié §2 |
| `docs/FULL_VERIFICATION_REPORT.md`, `docs/AI_PROJECT_STATE.md` | ce rapport + état |

**STOP — vérification locale terminée. Aucun `/analyze` déployé, aucun
déploiement, aucune donnée réelle utilisée.**
