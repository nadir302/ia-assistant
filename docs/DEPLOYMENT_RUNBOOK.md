# Deployment runbook — HireFlow (phases restantes, à autoriser distinctement)

> Préparé le 2026-12-14 après la phase de test/stabilisation (§16 de
> `AI_PROJECT_STATE.md`). Ce document **n'autorise aucun déploiement** :
> chaque étape marquée [OPÉRATEUR] ou [AUTORISATION] exige une décision
> explicite distincte. État vérifié le plus récent : les deux `/health`
> live répondent 200 (backend après cold start > 90 s) ; tentative
> `/analyze` contrôlée n°3 = HTTP 500 `AI_SERVICE_ERROR` (clé locale
> désalignée, `docs/ANALYZE_ATTEMPT_3.md`).

## 0. État des phases restantes

| Phase | État | Bloqueur |
|---|---|---|
| H2.3 CV réels | BLOQUÉ | Aucun fichier dans `eval/private/` (0, vérifié) — dépôt opérateur requis (`docs/PRIVATE_CV_PROTOCOL.md`) |
| `/analyze` contrôlé live | BLOQUÉ | Clé locale backend désalignée (booléen `MISMATCH` local ; échecs 480/398/567 ms) — alignement opérateur-only requis |
| Déploiement | NON AUTORISÉ | Étapes ci-dessous, dans l'ordre |

## 1. Confirmations Dashboard [OPÉRATEUR] (valeurs non secrètes uniquement)

Sur Render, pour `ia-assistant-1` (backend) et `ia-assistant-2` (AI), relever
et transmettre **uniquement** :

1. Commit déployé + date/heure du dernier déploiement de chaque service.
2. Présence (nom seulement) des variables : `INTERNAL_API_KEY`,
   `AI_SERVICE_URL`, `STORAGE_DRIVER` (+ sa valeur pour `STORAGE_DRIVER`,
   non secrète).
3. Comportement `autoDeploy` du service backend (le Blueprint `render.yaml`
   ne déclare pas `autoDeploy` : défaut plateforme = **UNVERIFIED**).
4. Comparaison masquée des clés **déployées** entre les deux services :
   restituer uniquement `MATCH` / `MISMATCH`.

## 2. Alignement local [OPÉRATEUR, action privée]

1. Aligner `INTERNAL_API_KEY` du backend local sur celle du service AI live
   (valeur jamais transmise à l'agent ni committée).
2. Vérifier `MATCH` en booléen seul.
3. Nouvelle autorisation distincte pour une tentative `/analyze` n°4
   (protocole `docs/ANALYZE_TEST_PLAN.md`, un seul appel, cleanup).

## 3. Répétition migration sur branche Neon [AUTORISATION]

La migration `20261214130000_h2_calibration_history` est déjà prouvée sur la
base de test locale (suites vertes, `migrate status` à jour). Sur une
**branche Neon dédiée** (jamais la production) :

```bash
# DATABASE_URL / DIRECT_URL = URL de la branche Neon de test uniquement
npx prisma migrate deploy
npx prisma migrate status   # attendu : toutes les migrations à jour
```

Puis rejouer localement la batterie complète contre cette branche si les
identifiants de test doivent y pointer (optionnel).

## 4. Décision de merge/déploiement [AUTORISATION EXPLICITE]

Ordre recommandé (compatibilité des contrats vérifiée au code) :

1. Déployer d'abord le service AI (`ia-assistant-2`) sur la branche/commit
   `feature/ai-quality`, ou simultanément : l'ancien backend ignore les
   champs additifs (zod strip) et le nouveau backend les accepte en
   optionnel — les deux sens sont compatibles pendant la transition.
2. Merger `feature/ai-quality` → `main` puis pousser (si `autoDeploy` actif,
   le backend se redéploie et `npm start` exécute `migrate deploy`
   **automatiquement** : traiter push + migration comme une seule opération).
3. Si `autoDeploy` est inactif/manuel : déclencher le déploiement backend
   manuellement après l'étape 3 validée.

Points d'attention :

- La migration est additive (défauts pour les lignes existantes) ; seule
  l'unicité `AIAnalysis.applicationId` est retirée. Un rollback de code
  après création de lignes d'historique multiples ne doit **pas** tenter de
  restaurer l'index unique sans nettoyage préalable.
- Fichiers CV historiques : le code déployé inclut les lectures croisées
  inter-pilotes (F2) ; les fichiers perdus sur disque éphémère restent
  irrécupérables côté serveur.

## 5. Vérification post-déploiement [AUTORISATION]

1. `GET /health` des deux services (prévoir le cold start gratuit).
2. Un `/analyze` contrôlé avec compte de test synthétique créé par
   l'opérateur sur tables dédiées, puis nettoyage vérifié (même protocole
   que `docs/ANALYZE_TEST_PLAN.md` §3, branche 422 incluse après un 200).
3. Contrôle qu'aucune analyse historique n'a été écrasée (historique
   versionné visible côté recruteur) et que les scores des nouvelles
   analyses portent `scoring_version: "2.0"`.
4. Premier run hébergé de `.github/workflows/ci.yml` (déclenché par le push).

## 6. Hors périmètre de ce runbook

H2.3 (dépôt CV réels), matching sémantique H4 (conditionné à H2.3), DOCX/OCR
(hors V3 d'origine), rétention automatique et suppression recruteur
(décisions juridiques/opérateur). Aucun de ces points n'est requis pour
déployer l'état actuel stabilisé.

**STOP — aucun déploiement n'est autorisé par ce document.**
