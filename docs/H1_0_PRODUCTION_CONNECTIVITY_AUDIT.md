# H1.0 — Production Connectivity Audit (READ-ONLY)

| Champ | Valeur |
|---|---|
| Phase | **H1.0 — Production Connectivity Audit** |
| Mode | **Strictement lecture seule** |
| Date des vérifications live | 2026-12-13 |
| Branche inspectée | `main` |
| HEAD inspecté | `94f689d` |
| Appels live effectués | Uniquement des `GET` non authentifiés vers des endpoints publics de santé déjà connus |
| Appel `/analyze` en production | **Non effectué** |
| Secrets affichés ou enregistrés | **Aucun** |
| Modifications de code, configuration, variables, services Render, Blueprint ou base de données | **Aucune** |

> Vocabulaire utilisé :
> - **VERIFIED** : directement confirmé par une observation live.
> - **CODE-VERIFIED** : confirmé par inspection du code ou de `render.yaml`.
> - **UNVERIFIED** : impossible à confirmer sans accès Render, journaux, configuration réelle ou autorisation supplémentaire.

Le seul fichier créé par cette phase est ce rapport documentaire :
`docs/H1_0_PRODUCTION_CONNECTIVITY_AUDIT.md`.

---

## 1. Architecture Backend → AI

Le flux prévu par le code est le suivant :

```text
Navigateur
  → Frontend Vercel
  → Backend Express sur Render
  → POST ${AI_SERVICE_URL}/analyze
      Content-Type: multipart/form-data
      champ cv : PDF
      champ job : JSON du poste
      header X-Internal-Api-Key : <valeur non affichée>
  → Service Flask AI
  → JSON d'analyse
  → validation Zod côté backend
  → persistance / réponse au recruteur
```

Points vérifiés dans le code :

- Le frontend ne contacte pas le service AI directement ; seul le backend appelle `/analyze`.
- Le backend construit l’URL à partir de `AI_SERVICE_URL`, lit dynamiquement la clé interne et applique un timeout via `AbortController`.
- La requête est un `POST` multipart contenant `cv` et `job`.
- Le service Flask expose :
  - `GET /health`, sans authentification interne ;
  - `POST /analyze`, protégé par le header `X-Internal-Api-Key` comparé en temps constant.
- Le backend mappe ensuite les réponses ou erreurs AI vers ses propres codes HTTP.

Références principales :

- `backend/src/lib/aiConfig.ts`
- `backend/src/index.ts`
- `backend/src/routes/applications.ts`
- `ai-service/app.py`
- `ai-service/config.py`
- `ai-service/gunicorn.conf.py`
- `ai-service/Dockerfile`
- `render.yaml`

---

## 2. Services Render déclarés et services live connus

### 2.1 Services déclarés dans `render.yaml`

| Service déclaré | Type / runtime | Racine | Plan déclaré | Health check déclaré | Variables déclarées pertinentes |
|---|---|---|---|---|---|
| `hireflow-ai` | Web service Docker | `ai-service` | `free` | `/health` | `INTERNAL_API_KEY` avec `sync: false` ; `FLASK_ENV=production` |
| `hireflow-api` | Web service Node.js | `backend` | `free` | `/health` | `NODE_ENV=production` ; `AI_SERVICE_URL` avec `sync: false` ; `INTERNAL_API_KEY` avec `sync: false` ; `AI_SERVICE_TIMEOUT_MS=30000` |

Le Blueprint déclare donc deux services distincts, mais il ne contient ni l’URL réelle du service AI ni les valeurs des secrets : `AI_SERVICE_URL` et `INTERNAL_API_KEY` sont seulement référencés avec `sync: false`.

### 2.2 Services ou hôtes live déjà connus

| Élément déclaré ou candidat | Hôte / observation live connue | Conclusion prudente |
|---|---|---|
| Backend déclaré `hireflow-api` | `https://ia-assistant-1-6gut.onrender.com/health` répond avec `"service":"hireflow-api"` | Une application backend HireFlow répond sur cet hôte. Le nom Render du service et son lien avec le Blueprint restent **UNVERIFIED**. |
| AI déclaré `hireflow-ai` | `https://hireflow-ai.onrender.com/health` répond une page Render « Service Suspended » | L’hôte candidat est traité par Render comme un service suspendu. Il n’est pas démontré qu’il s’agisse exactement du service du Blueprint, ni qu’un autre service AI n’existe sous un autre hôte. |
| Backend sous l’hôte hypothétique `hireflow-api.onrender.com` | Non vérifié dans cette phase : cet hôte n’était pas un endpoint live déjà confirmé | Ne doit pas être supposé être le backend réellement utilisé. |

### 2.3 Écart Blueprint / live

- Le service backend déclaré s’appelle `hireflow-api`.
- L’hôte backend live déjà connu est `ia-assistant-1-6gut.onrender.com`, sans correspondance évidente de nom.
- La réponse JSON du backend contient `"service":"hireflow-api"`, mais cette valeur vient du code applicatif et ne prouve pas le nom du service Render sous-jacent.
- Pour l’AI, aucun hôte Flask fonctionnel n’a été confirmé par un `GET /health` renvoyant le JSON Flask attendu.

Classification :

- Noms et paramètres du Blueprint : **CODE-VERIFIED**.
- Réponses live des hôtes ci-dessus : **VERIFIED**.
- Identité Render réelle des services et source de vérité Blueprint/manual configuration : **UNVERIFIED**.

---

## 3. Résultats des vérifications live autorisées

Seules des requêtes `GET` non authentifiées vers les health checks publics déjà connus ont été effectuées. Aucune connexion, aucun upload, aucune candidature et aucun appel `/analyze` n’ont été réalisés.

| URL vérifiée | Date / heure de l’en-tête HTTP de réponse | Statut HTTP | Réponse utile |
|---|---|---:|---|
| `https://ia-assistant-1-6gut.onrender.com/health` | `Sun, 13 Dec 2026 21:32:58 GMT` | **200** | JSON : `"service":"hireflow-api"`, `"status":"ok"`, timestamp applicatif présent. |
| `https://ia-assistant-1-6gut.onrender.com/health/db` | `Sun, 13 Dec 2026 21:32:59 GMT` | **200** | JSON : `"service":"hireflow-api"`, `"status":"ok"`, `"database":"connected"`. |
| `https://hireflow-ai.onrender.com/health` | `Sun, 13 Dec 2026 21:33:00 GMT` | **503** | Page HTML Render intitulée « Service Suspended » ; en-tête `x-render-routing: suspend`. Ce n’est pas le JSON Flask attendu. |

Interprétation limitée aux observations :

- Le backend joignable sur l’hôte connu répond et déclare sa base de données connectée.
- L’hôte AI candidat ne renvoie pas la réponse Flask `{"service":"hireflow-ai","status":"ok"}` ; la requête est arrêtée au niveau Render comme service suspendu.
- Ces vérifications ne prouvent ni la valeur de `AI_SERVICE_URL`, ni l’état d’un éventuel autre service AI.

---

## 4. Vérification du code backend

### 4.1 Lecture de `AI_SERVICE_URL`

Dans `backend/src/lib/aiConfig.ts` :

- `getAiServiceUrl()` lit `process.env.AI_SERVICE_URL` à chaque appel.
- Si la variable est absente ou vide, le code retombe sur `http://localhost:5000`.
- Une seule barre oblique finale est retirée si elle est présente.
- Aucune validation syntaxique complète de l’URL n’est effectuée par cette fonction au moment de l’appel.

La valeur réellement présente en production n’a pas été lue ni affichée dans cette phase.

### 4.2 Validation en production

Au démarrage, `backend/src/index.ts` appelle successivement :

1. `validateAiConfigForStartup()`
2. les validations email existantes
3. `validateProductionEnv()`

`validateProductionEnv()` ne s’applique que si `NODE_ENV` vaut `production`. Dans ce mode, elle exige notamment :

- la présence de `AI_SERVICE_URL` ;
- la présence d’`INTERNAL_API_KEY`, avec une longueur minimale de 16 ;
- l’absence d’URL AI en `localhost`, `127.0.0.1` ou `[::1]`.

Limites de cette validation :

- Elle ne vérifie pas que `AI_SERVICE_URL` pointe vers un service existant ou joignable.
- Elle ne vérifie pas que l’hôte correspond à `hireflow-ai`.
- Elle ne vérifie pas l’égalité de la clé backend avec celle de l’AI.
- Si le processus live n’est pas réellement en `NODE_ENV=production`, cette validation est court-circuitée.

Le fait que le backend réponde en live ne permet donc pas de conclure que sa configuration AI de production est correcte.

### 4.3 Construction de l’URL `/analyze`, payload et header

Dans `backend/src/routes/applications.ts`, le backend :

- construit `${getAiServiceUrl()}/analyze` ;
- envoie un `POST` multipart ;
- ajoute le PDF dans le champ `cv` ;
- ajoute le JSON du poste dans le champ `job` ;
- envoie le header `X-Internal-Api-Key` avec la valeur lue depuis `INTERNAL_API_KEY` ;
- ne journalise pas la valeur de la clé dans le code inspecté.

Aucune valeur de clé n’est reproduite dans ce rapport.

### 4.4 Timeout

Le timeout est calculé par `getAiTimeoutMs()` :

1. `AI_SERVICE_TIMEOUT_MS` ;
2. sinon `AI_TIMEOUT_MS` ;
3. sinon `30000` ms.

`render.yaml` déclare `AI_SERVICE_TIMEOUT_MS=30000` pour le backend du Blueprint. La valeur réellement active sur l’hôte live reste **UNVERIFIED**.

### 4.5 Gestion des erreurs et mapping

Le comportement codé est le suivant :

| Situation côté AI / réseau | Comportement actuel du backend |
|---|---|
| HTTP 422 de Flask | Retourne 422 avec le code et le message transmis par l’AI, ou `UNREADABLE_PDF` par défaut. |
| HTTP 401 de Flask | Retourne 500 `AI_SERVICE_ERROR`. |
| Autre réponse non-2xx | Retourne 502 `AI_SERVICE_ERROR`. |
| HTTP 200 mais JSON invalide ou schéma Zod invalide | Retourne 502 `AI_INVALID_RESPONSE`. |
| Timeout via `AbortError` | Retourne 504 `AI_TIMEOUT`, sans nouvelle tentative. |
| Erreur de connexion réseau (`ECONNREFUSED`, `ECONNRESET`, `ENOTFOUND`, etc.) | Une nouvelle tentative est effectuée ; en cas d’échec persistant, retour 503 `AI_UNAVAILABLE`. |
| Autre exception | Retour 503 `AI_UNAVAILABLE`. |

Conséquence importante pour le diagnostic :

- Si `AI_SERVICE_URL` pointe vers l’hôte candidat suspendu et si le `POST /analyze` reçoit une réponse HTTP 503 de Render, le code backend classerait cette réponse non-2xx en **502 `AI_SERVICE_ERROR`**, et non en 503.
- Si l’URL pointe vers un hôte injoignable ou si la connexion échoue avant une réponse HTTP, le backend peut retourner **503 `AI_UNAVAILABLE`** après une tentative supplémentaire.

Aucun de ces deux cas n’a été observé en production pendant H1.0, car `/analyze` n’a pas été appelé.

---

## 5. Vérification du service AI

### 5.1 Route `/health`

Dans `ai-service/app.py`, `GET /health` :

- ne demande pas la clé interne ;
- retourne `{"service":"hireflow-ai","status":"ok"}`.

L’hôte candidat ne renvoie pas ce JSON, mais la page HTML Render « Service Suspended ». La requête n’atteint donc pas Flask sur cet hôte, ou le service correspondant n’y est pas en cours d’exécution.

### 5.2 Route `/analyze` et authentification interne

`POST /analyze` vérifie d’abord le header `X-Internal-Api-Key` :

- la clé attendue est relue dynamiquement depuis l’environnement, avec repli sur la valeur importée depuis `config.py` ;
- si la clé attendue est vide ou si la clé fournie diffère, Flask retourne HTTP 401 ;
- la comparaison utilise `hmac.compare_digest`.

Après authentification, Flask contrôle notamment :

- la présence du fichier `cv` ;
- le caractère non vide du fichier et sa taille maximale ;
- le type de contenu lorsqu’il est fourni ;
- les magic bytes `%PDF` ;
- la présence et la validité JSON du champ `job` ;
- la validation Pydantic du poste ;
- les erreurs d’extraction texte, mappées principalement en 400 ou 422.

Cette route n’a pas été appelée en production pendant H1.0.

### 5.3 Conditions de démarrage Flask et Gunicorn

Le démarrage déclaré est cohérent avec le code suivant :

- `render.yaml` définit `hireflow-ai` comme service Docker, avec racine `ai-service` et `dockerfilePath: ./Dockerfile`.
- Le `Dockerfile` utilise Python 3.12-slim, installe `requirements.txt`, copie l’application et définit :
  - `PORT=5000` par défaut dans l’image ;
  - `FLASK_ENV=production` ;
  - la commande `gunicorn -c gunicorn.conf.py -b 0.0.0.0:${PORT} app:app`.
- `gunicorn.conf.py` utilise par défaut :
  - le port `PORT` ou 5000 ;
  - 2 workers synchrones ;
  - un timeout worker de 120 secondes.
- Le chargement du modèle spaCy dans `post_worker_init` est protégé par un `try/except` et ne devrait pas, à lui seul, empêcher le démarrage si le modèle est indisponible.

Point de vigilance code-vérifié :

- `_validate_startup_config()` vérifie la clé en production, mais elle n’est appelée que dans le bloc `if __name__ == "__main__"`.
- En production Docker, Gunicorn importe `app:app` ; cette validation de démarrage n’est donc pas exécutée sur ce chemin.
- Si la clé attendue est absente dans un service Flask réellement démarré, `/health` peut toujours répondre, mais `/analyze` retournerait 401.

Ce mécanisme ne peut pas expliquer la page Render suspendue observée sur l’hôte candidat, car celle-ci intervient avant la réponse Flask.

---

## 6. Diagnostic

### 6.1 Cause immédiate la plus probable

**L’hôte AI candidat connu est arrêté au niveau Render avant d’atteindre Flask.**

Éléments directs :

- HTTP 503 sur `GET https://hireflow-ai.onrender.com/health` ;
- corps HTML Render « Service Suspended » ;
- en-tête `x-render-routing: suspend` ;
- absence du JSON Flask attendu par la route `/health`.

C’est le constat le plus solide de cette phase. Il explique pourquoi cet hôte précis ne peut pas servir d’endpoint AI fonctionnel.

### 6.2 Hypothèses non établies

Le H1.0 ne permet pas de choisir définitivement entre les explications suivantes :

1. **Le backend pointe effectivement vers cet hôte suspendu.**  
   Dans ce cas, la chaîne Backend → AI est rompue à l’hôte Render. Si le `POST /analyze` reçoit aussi une réponse HTTP non-2xx, le backend devrait en principe retourner 502 `AI_SERVICE_ERROR`, selon le code inspecté.

2. **Le backend pointe vers un autre hôte ou un autre service AI.**  
   Cet hôte pourrait être mal configuré, inaccessible ou appartenir à un service distinct. Selon le mode d’échec réseau ou HTTP, le backend peut retourner 503 `AI_UNAVAILABLE` ou 502 `AI_SERVICE_ERROR`.

3. **Le Blueprint n’est pas la source de vérité du déploiement live.**  
   L’écart entre le nom déclaré `hireflow-api` et l’hôte backend connu `ia-assistant-1-6gut.onrender.com` rend cette hypothèse plausible, mais non prouvée.

4. **Un service AI distinct existe sous une autre URL.**  
   Aucun `GET /health` Flask réussi n’a été observé dans cette phase pour établir cette possibilité.

5. **Le service AI réel démarre mais rejette l’authentification.**  
   Une clé absente ou différente produirait un 401 Flask, que le backend mapperait en 500. Rien dans les vérifications autorisées ne permet de confirmer ou d’exclure ce cas pour un éventuel autre hôte.

### 6.3 Conclusion du diagnostic

La rupture confirmée concerne l’hôte AI candidat suspendu au niveau Render. En revanche, la cause racine complète — valeur réelle de `AI_SERVICE_URL`, identité du service AI utilisé par le backend, état Render du service correspondant et correspondance des clés — reste **UNVERIFIED** sans accès aux métadonnées Render et aux journaux autorisés.

Aucune de ces hypothèses ne doit être présentée comme un fait établi.

---

## 7. Classification des constats

### VERIFIED

- `GET https://ia-assistant-1-6gut.onrender.com/health` a retourné HTTP 200 avec `"service":"hireflow-api"` et `"status":"ok"`.
- `GET https://ia-assistant-1-6gut.onrender.com/health/db` a retourné HTTP 200 avec `"database":"connected"`.
- `GET https://hireflow-ai.onrender.com/health` a retourné HTTP 503 avec une page Render « Service Suspended » et l’en-tête `x-render-routing: suspend`.
- La réponse AI candidate n’est pas le JSON Flask attendu.

### CODE-VERIFIED

- `render.yaml` déclare `hireflow-ai` en Docker et `hireflow-api` en Node.js, avec `AI_SERVICE_URL` et `INTERNAL_API_KEY` en `sync: false` côté backend.
- Le backend lit dynamiquement `AI_SERVICE_URL`, `INTERNAL_API_KEY` et le timeout, construit `/analyze`, envoie le header interne et mappe les erreurs selon `applications.ts`.
- La validation de production backend exige `AI_SERVICE_URL` et rejette localhost, sans vérifier la joignabilité ni l’identité du service cible.
- Flask expose `/health` sans clé et `/analyze` avec contrôle de clé en temps constant.
- La validation de démarrage Flask n’est pas exécutée lorsque l’application est importée par Gunicorn.
- Gunicorn et le `Dockerfile` sont configurés pour démarrer `app:app` sur `0.0.0.0:${PORT}`.

### UNVERIFIED

- Nom Render réel du service backend derrière `ia-assistant-1-6gut.onrender.com`.
- Lien entre ce service live et le service Blueprint `hireflow-api`.
- Valeur réelle et hôte effectif de `AI_SERVICE_URL` sur le backend live.
- Existence, identité et état d’un service AI distinct de l’hôte candidat suspendu.
- Présence et correspondance réelles des clés internes backend et AI.
- Mode réellement actif du backend live (`NODE_ENV=production` ou autre).
- Raison administrative ou plateforme de la suspension Render.
- Réponse réelle du backend à un appel authentifié `/analyze`.
- Journaux de démarrage Flask/Gunicorn du service AI réellement utilisé.

---

## 8. Limites de cette phase et vérifications nécessitant une autorisation distincte

Le diagnostic complet nécessiterait une inspection Render en lecture seule, explicitement autorisée, portant uniquement sur :

- les métadonnées des services correspondant aux hôtes connus ;
- la présence des variables par nom, sans affichage des valeurs ;
- l’hôte configuré dans `AI_SERVICE_URL`, avec occultation de tout secret éventuel ;
- les événements et journaux de déploiement ou de suspension ;
- les journaux backend autour des appels d’analyse, sans payload CV ni secret.

Un appel de production à `/analyze` resterait une vérification séparée, car il exige un contexte authentifié et un CV synthétique autorisé. Il n’a pas été effectué pendant H1.0.

---

## 9. Conclusion H1.0

- Le backend connu répond en HTTP 200 sur `/health` et `/health/db`.
- L’hôte AI candidat connu répond HTTP 503 comme service Render suspendu, avant Flask.
- Le code Backend → AI est cohérent dans sa construction d’URL, son header, son timeout et son mapping d’erreurs.
- La configuration réellement active en production et l’identité du service AI utilisé par le backend ne sont pas établies par les seules vérifications autorisées.
- La cause immédiate la plus probable de l’indisponibilité sur l’hôte candidat est sa suspension au niveau Render ; la cause racine de configuration ou de déploiement reste **UNVERIFIED**.

Aucun code, aucune configuration, aucune variable d’environnement, aucun service Render, aucun Blueprint et aucune donnée n’ont été modifiés pendant H1.0.

**STOP — aucune correction et aucune phase suivante sans autorisation explicite.**
