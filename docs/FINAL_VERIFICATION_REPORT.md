# Vérification finale locale — batterie complète (2026-12-14)

| Champ | Valeur |
|---|---|
| Demande | « terminer la création … puis tester tous les actions » |
| HEAD de départ | `bed4bb0` (validation externe préparée) |
| Données réelles | **Aucune** — `eval/private/` créé vide, ignoré par git, aucun CV déposé |
| Appels `/analyze` (réseau) | **Aucun** (prérequis non remplis, §3) |
| Code modifié pendant cette étape | **Aucun** (vérifications + ce rapport uniquement) |

---

## 1. Batterie exécutée (résultats réels)

| Suite | Commande | Résultat | Niveau |
|---|---|---|---|
| Service AI (pytest complet) | `python -m pytest -q` (`ai-service/`) | **152 passed** | VERIFIED |
| Harnais d'évaluation | `python -m pytest eval -q` | **32 passed** | VERIFIED |
| Golden | `run_eval.py --check-golden` | **OK (20 items)** | VERIFIED |
| Backend typecheck | `npx tsc --noEmit` | exit 0 | VERIFIED |
| Backend (Vitest complet) | `npx vitest run` | **218 passed** (19 fichiers) | VERIFIED |
| Frontend tests | `npx vitest run src/lib/utils.test.ts` | **4 passed** | VERIFIED |
| Frontend typecheck | `npx tsc --noEmit` | exit 0 | VERIFIED |
| Frontend build | `npm run build` | **succès** (pages statiques + dynamiques générées) | VERIFIED |

Couverture fonctionnelle locale ainsi exercée : endpoint AI complet via client
de test Flask (authentification par clé, extraction, qualité H1.2 avec refus
422, matching/négations H1.4, injections H1.5, extraction/mises en page H1.3,
couverture/bonus H2.1a–H2.2), routes backend avec AI mocké (persistance zod des
champs additifs incluse), harnais corpus 200 + golden/déterminisme, build
frontend complet.

## 2. Ce qui reste impossible à tester depuis ici (bloqueurs externes)

| Étape restante | Bloqueur exact | Action requise (opérateur) |
|---|---|---|
| Exécution H2.3 sur CV réels | `eval/private/` **vide** — aucun CV déposé, aucune annotation | Déposer des CV anonymisés consentis + annotations (`docs/PRIVATE_CV_PROTOCOL.md`), puis autoriser le run |
| Test contrôlé `/analyze` déployé | Prérequis non remplis : restitution `MATCH`/`MISMATCH` non reçue ; clés locales en MISMATCH mesuré ; alignement/redéploiement déployés non autorisés ni effectués | Exécuter `docs/RENDER_OPERATOR_PROCEDURE.md`, restituer le formulaire §8 ; autoriser distinctement alignement + redéploiements, puis le test (`docs/ANALYZE_TEST_PLAN.md`) |
| Déploiement du code H1/H2 | Aucun push/merge autorisé ; risque d'auto-déploiement au merge non confirmé au Dashboard | Confirmer `autoDeploy` sur les deux services live, puis décision distincte de merge/déploiement |
| Calibration H2.3 (valeurs formation/expérience) | Données réelles absentes (voir ligne 1) | Run H2.3 ci-dessus, puis propositions chiffrées soumises à approbation |

Aucun de ces points ne peut être levé par l'agent seul : ils exigent soit
l'accès opérateur au Dashboard Render, soit des documents que seul
l'opérateur peut fournir.

## 3. État du dépôt

- Branche `feature/ai-quality`, HEAD après cette étape : voir commit associé.
- Arbre propre hors `backend/scripts/h1_0_f_live_ai_smoke.ts` (non suivi,
  préexistant, toujours exclu).
- `eval/private/` : créé **vide**, couvert par `eval/.gitignore:5`
  (`git check-ignore` exit 0, `git ls-files` vide) — prêt à recevoir les CV.

**STOP — tout le reste exige une action ou une autorisation de l'opérateur
(§2). Aucune autre modification n'est effectuée.**
