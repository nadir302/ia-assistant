# HireFlow — État du projet AI

| Champ | Valeur |
|---|---|
| Phase courante | **H0 partiellement terminé** (validation humaine en attente) ; pré-phases **H1.0-A → H1.0-F** terminées ; **H1 non démarrée** |
| Date de mise à jour | 2026-12-14 |
| Branche de travail | `feature/ai-baseline` (créée depuis `main` @ `94f689d`) |
| HEAD de départ | `94f689d` — `fix(frontend): use API_URL for candidate CV operations` |
| Code métier modifié | **Aucun** |
| Migration exécutée | **Aucune** |
| Configuration de production modifiée | **Aucune** |
| Secret lu, affiché ou journalisé | **Aucun** |
| Appel `/analyze` effectué | **1**, contrôlé (H1.0-F), sur données synthétiques et base de test vers le service AI Live |

> Niveaux de preuve utilisés dans ce document :
> - **VERIFIED** : exécuté et observé directement.
> - **HTTP-VERIFIED** : observé via une réponse HTTP réelle.
> - **CODE-VERIFIED** : lu dans le code, non exercé de bout en bout.
> - **DASHBOARD-VERIFIED** : rapporté par une vérification manuelle du Dashboard Render.
> - **OPERATOR-DECLARED** : affirmé par l'opérateur, non reproduit par l'agent.
> - **UNVERIFIED** : non établi, avec la raison indiquée.

---

## 1. Phase courante

Aucune phase n'est en cours d'exécution. Le projet est en attente d'autorisation explicite.

- **H0** est documentaire et partiellement terminé : audit, mesures locales et documentation produits ; dataset annoté, smoke tests authentifiés et vérifications de production non réalisés.
- **H1.0-A → H1.0-F** sont des pré-phases de diagnostic, strictement en lecture seule, consacrées à la connectivité de production et à la configuration du lien Backend → AI. H1.0-F a exécuté un unique appel `/analyze` synthétique depuis un backend local vers le service AI Live.
- **H1** (fiabilité du moteur AI) n'a pas été démarrée.
- Aucun code métier, schéma Prisma, test, fichier de configuration, service Render/Vercel ou secret n'a été modifié pendant H0 et H1.0-A → H1.0-F.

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

### Phases en attente

| Phase | Statut | Déclenchement |
|---|---|---|
| H1 — AI Engine Reliability | Non démarrée | Autorisation explicite requise. |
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

---

## 4. Fichiers créés ou modifiés

### Documents

| Fichier | Nature |
|---|---|
| `docs/HIREFLOW_BASELINE.md` | Audit H0 : architecture, endpoints, modèles, tests, mesures, bugs, risques, limites. |
| `docs/AI_PROJECT_STATE.md` | Ce document, mis à jour pour refléter H0 et H1.0-A → H1.0-E. |
| `docs/H1_0_PRODUCTION_CONNECTIVITY_AUDIT.md` | Connectivité production et correspondance des erreurs. |
| `docs/H1_0_B_RENDER_CONFIGURATION.md` | Configuration Render, identités des services, variables. |
| `docs/H1_0_C_BACKEND_AI_INTEGRATION_TEST.md` | Enregistrement du test arrêté et des préconditions manquantes. |
| `docs/H1_0_D_DATABASE_CONNECTIVITY_AUDIT.md` | Connectivité base de données et statut des migrations. |
| `docs/H1_0_E_CONFIGURATION_AUDIT.md` | Audit de configuration Backend ↔ AI et matrice de classification. |

### Fichiers métier, configuration, migrations

**Aucun.**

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
| P0-3 | **Faux positif « formation en cours »** : la fenêtre de détection autour du diplôme capture `Present` d'une expérience voisine ; même diplôme = **100** ou **25** selon le CV (total 100 vs 89). | Comparaison `strong_match_cv.pdf` vs `injection_cv.pdf` ; fenêtre ±60/+120 caractères. | VERIFIED (scorer) |
| P0-4 | **Historique d'analyse écrasé** : `AIAnalysis.applicationId` est unique et l'analyse utilise `upsert`. | `schema.prisma` + `applications.ts` ; test existant « re-analysis replaces previous result ». | CODE-VERIFIED (test-confirmed) |
| P0-5 | **Incohérence de stockage** : plusieurs endpoints CV utilisent `fs` au lieu de `FileStore` alors que `STORAGE_DRIVER` peut valoir `postgres`. | `candidates.ts`, `applications.ts` vs `storage.ts`. Valeur réelle en production non fournie. | CODE-VERIFIED ; production UNVERIFIED |

### P1 — précision, couverture, transparence

| ID | Problème | Preuve | Confiance |
|---|---|---|---|
| P1-1 | Pertinence d'expérience lexicale limitée au bloc/ligne : « Web Developer » (2 ans) non compté pour « Frontend Engineer » ; expérience `null`, total 35. | `partial_match_cv.pdf` | VERIFIED |
| P1-2 | Les informations non vérifiées valent 0 point ; score et couverture confondus. | breakdown `33 / null / 100` → total 35. | VERIFIED |
| P1-3 | Absence d'indicateurs séparés : couverture des preuves, couverture de vérification, confiance, qualité documentaire. | `analyzer/schemas.py`, contrat backend, panneau AI frontend. | CODE-VERIFIED |
| P1-4 | Absence de section « gaps » structurée et de questions d'entretien. | Schéma AI et interface : strengths/limitations seulement. | CODE-VERIFIED |
| P1-5 | Taxonomie limitée à **60 compétences**, sans catégories ni variantes FR/EN au-delà des alias. | `data/skills.json`. | VERIFIED |
| P1-6 | `spaCy en_core_web_sm` chargé dans chaque worker Gunicorn mais **jamais utilisé** par le pipeline. | `gunicorn.conf.py` vs `app.py` / `scorer.py`. | CODE-VERIFIED |
| P1-7 | Dérive documentaire : `docs/AI_SCORING.md` surestime spaCy et décrit un comportement formation non conforme au code. | Comparaison doc / code. | CODE-VERIFIED |
| P1-8 | Aucun dataset annoté de 60–200 CV ni métriques precision/recall/evidence/stabilité. | 4 PDFs de fixtures, 5 CV inline. | VERIFIED (absence) |

### P2 — robustesse, sécurité, opérations

| ID | Problème | Preuve | Confiance |
|---|---|---|---|
| P2-1 | Rate limiting en mémoire, par instance, réinitialisé au redémarrage. | `express-rate-limit` sans store partagé. | CODE-VERIFIED ; multi-instances UNVERIFIED |
| P2-2 | Brevo `503 EMAIL_UNAVAILABLE` non retesté. | Aucun envoi exécuté en H0/H1.0. | UNVERIFIED |
| P2-3 | Projet Vercel `ia-assistant-frontend` en échec (préexistant). | Statut GitHub du commit `94f689d`. | VERIFIED |
| P2-4 | Le nom du service Render live diffère de `render.yaml`. | Hôte `ia-assistant-1` vs `hireflow-api` déclaré. | VERIFIED (écart) ; cause UNVERIFIED |
| P2-5 | Le secret JWT par défaut possède une longueur valide ; seul un contrôle présence/longueur est appliqué. | `lib/auth.ts` + `index.ts`. | CODE-VERIFIED |
| P2-6 | Pas d'OCR : les PDF scannés échouent en `422 NO_TEXT_EXTRACTED`. | `extractor.py` ; tests passants. | VERIFIED |
| P2-7 | Motifs d'injection limités et basés sur des lignes ; obfuscations non testées. | `analyzer/matcher.py` ; tests simples. | CODE-VERIFIED |
| P2-8 | La suppression des lignes d'injection décale le texte et peut influencer des composants non liés. | `matcher.py` ; impact non mesuré. | CODE-VERIFIED ; impact UNVERIFIED |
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
| 7 | Dataset d'évaluation absent | 60–200 paires CV/offre | Métriques de qualité non mesurables |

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
- Pas de rapport par exigence avec couverture, confiance et qualité documentaire.
- Pas de dataset de référence ni de métriques mesurées.
- Une seule analyse par candidature ; pas d'historique versionné.
- Tests d'injection limités au texte simple.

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

Les durées locales proviennent d'une machine Windows et ne constituent ni une mesure Render ni un SLA.

---

## 12. État Git

```text
Branche de travail : feature/ai-baseline @ e2e8a19
Point de départ   : main @ 94f689d
Commit documentaire H0/H1.0-A→E : docs/ uniquement (7 documents)
Push              : aucun
Merge             : aucun
Code métier       : identique à 94f689d
Non commité       : docs/AI_PROJECT_STATE.md (modifié), docs/H1_0_F_CONTROLLED_AI_TEST.md (nouveau),
                    backend/scripts/h1_0_f_live_ai_smoke.ts (outil de test, hors src/**)
```

- Aucun fichier de code, de configuration ou de migration dans le commit.
- Aucune réécriture d'historique, aucun force push.
- `main` reste à `94f689d`.

---

## 13. Prochaines actions autorisées

### Déjà autorisées et réalisées

1. Mise à jour de ce document pour refléter H0 et H1.0-A → H1.0-F.
2. Création de `feature/ai-baseline` depuis `main` @ `94f689d` et commit des documents `docs/`.
3. Exécution de H1.0-F : un appel `/analyze` synthétique depuis un backend local vers l'AI Live, avec nettoyage complet et rapport `docs/H1_0_F_CONTROLLED_AI_TEST.md`.

### En attente d'autorisation explicite

1. **Nouvelle tentative H1.0-F** après alignement de la clé locale sur celle de l'AI déployée. Prérequis : `INTERNAL_API_KEY` de `ia-assistant-2` confirmée dans Render, valeur locale mise à jour sans communication, autorisation d'un second appel unique.
2. **Compléter les preuves de production** : commit backend déployé, valeur de `STORAGE_DRIVER`, déploiements postérieurs aux modifications de variables.
3. **H1 — AI Engine Reliability** : après validation de H1.0-F et autorisation distincte. Priorités proposées :
   1. Rétablir et vérifier durablement le lien Backend ↔ AI.
   2. Corriger les sémantiques `0/0`, non vérifié et données manquantes (H2 pour le scoring).
   3. Corriger la fenêtre « formation en cours ».
   4. Rendre le stockage CV cohérent avec `STORAGE_DRIVER`.
   5. Construire le dataset de référence (60 puis 200 CV) et les métriques.
   6. Renforcer les preuves et les tests d'injection.

### Interdictions maintenues

- Pas de H1 sans autorisation explicite.
- Pas de modification de production, de migration ou de variable d'environnement sans validation.
- Pas de LLM externe, OCR, refonte design ou refactoring global non approuvé.
- Pas de réactivation Render, synchronisation de blueprint ni test authentifié sur données réelles sans accord.
- Pas d'appel `/analyze` en production.

---

## 14. Conclusion

- Le socle local est fonctionnel et couvert : **218 tests backend, 35 tests AI, 4 tests frontend**, typechecks et build Next.js réussis.
- Le moteur AI est déterministe mais présente des défauts reproductibles de scoring, de preuve et de formation.
- Le Backend et l'AI répondent en HTTP 200 sur leurs health checks, avec des latences élevées et variables.
- Le mécanisme Backend → AI est entièrement **CODE-VERIFIED**, mais aucun élément du lien n'est **RUNTIME-VERIFIED**.
- H1.0-F a établi que le Backend atteint bien l'AI Live et que `/analyze` répond vite une fois chaude (480 ms), mais que l'authentification interne échoue : HTTP 500 `AI_SERVICE_ERROR`, aucune analyse persistée.
- L'égalité des clés reste **UNVERIFIED** ; l'échec de H1.0-F est compatible avec une clé locale différente ou une clé absente côté AI.
- Aucune régression n'a été introduite : **aucun code métier n'a été modifié**.

**État global : BLOCKED** sur l'authentification Backend → AI. La prochaine action utile est l'alignement de la clé locale puis un second appel unique. **STOP — aucune action H1 ne doit être lancée avant autorisation explicite.**
