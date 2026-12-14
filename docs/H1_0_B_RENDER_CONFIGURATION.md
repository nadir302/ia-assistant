# H1.0-B — Render Configuration Verification (READ-ONLY)

| Champ | Valeur |
|---|---|
| Phase | **H1.0-B — Render Configuration Verification** |
| Mode | **Strictement lecture seule** |
| Date des observations | 2026-12-13 |
| Branche inspectée | `main` |
| HEAD inspecté | `94f689d` |
| Appels live effectués | Uniquement des `GET /health` publics, sans authentification |
| Appel `/analyze` | **Non effectué** |
| Changement de variable, redéploiement, Blueprint Sync, création/suppression de service | **Aucun** |
| Valeurs de secrets affichées ou enregistrées | **Aucun** |
| Fichier créé par cette phase | `docs/H1_0_B_RENDER_CONFIGURATION.md` uniquement |
| Finalisation | Preuves complémentaires issues des vérifications manuelles du Dashboard Render, distinguées ci-dessous des observations automatisées |

> Classification et provenance :
> - **VERIFIED** : directement confirmé par une observation automatisée live pendant H1.0-B.
> - **MANUAL-VERIFIED** : confirmé par les captures ou vérifications manuelles du Dashboard Render communiquées pour la finalisation ; cette catégorie ne résulte pas d’un accès automatisé authentifié à Render.
> - **CODE-VERIFIED** : confirmé par `render.yaml`, le code ou la documentation suivie du dépôt.
> - **UNVERIFIED** : non confirmé par les observations automatisées, les vérifications manuelles fournies, le code ou le Blueprint.

---

## 1. Méthode et limite d’accès

La vérification a consisté à :

1. relire `render.yaml` ;
2. rechercher dans les fichiers suivis les hôtes Render, noms de services et identifiants éventuels ;
3. résoudre en DNS les hôtes backend et AI connus ou conventionnels ;
4. effectuer uniquement des `GET /health` non authentifiés ;
5. vérifier si un accès Render en lecture seule était disponible dans la session.

Résultat de l’accès Render :

- Render CLI : **absente** de l’environnement d’audit.
- Variables de token Render recherchées par nom uniquement (`RENDER_API_TOKEN`, `RENDER_TOKEN`, `RENDER_API_KEY`) : **absentes**.
- Dashboard Render ouvert en navigateur : redirection vers la page de connexion ; aucune session authentifiée utilisable n’a été constatée.
- Aucun identifiant n’a été saisi et aucune authentification n’a été tentée.

En conséquence, lors de la phase automatisée initiale, les métadonnées de compte, la liste authoritative des services, les présences réelles des variables de production, les événements Render et les journaux de déploiement n’ont pas pu être consultés directement.

La finalisation H1.0-B intègre ensuite des vérifications manuelles du Dashboard Render. Elles sont explicitement étiquetées **MANUAL-VERIFIED** ci-dessous et ne sont pas confondues avec les observations automatisées **VERIFIED**.

---

## 2. Configuration déclarée dans `render.yaml`

**CODE-VERIFIED** — source : `render.yaml`.

| Service déclaré | Runtime | Racine / point d’entrée | Plan | Health check | Variables pertinentes déclarées |
|---|---|---|---|---|---|
| `hireflow-ai` | Docker | `ai-service`, `./Dockerfile` | `free` | `/health` | `INTERNAL_API_KEY` en `sync: false` ; `FLASK_ENV=production` |
| `hireflow-api` | Node.js | `backend` ; build `npm install --include=dev && npm run build` ; start `npm start` | `free` | `/health` | `NODE_ENV=production` ; `STORAGE_DRIVER=postgres` ; `AI_SERVICE_URL` en `sync: false` ; `INTERNAL_API_KEY` en `sync: false` ; `AI_SERVICE_TIMEOUT_MS=30000` |

Le Blueprint ne contient pas les valeurs de `AI_SERVICE_URL` ni des clés internes. Il déclare seulement leur nom et, pour les secrets ou valeurs gérées hors Blueprint, `sync: false`.

---

## 3. Identité du backend réellement joignable

### 3.1 Hôte backend live déjà connu

Hôte non sensible déjà documenté :

```text
https://ia-assistant-1-6gut.onrender.com
```

Observations H1.0-B :

- DNS : CNAME vers `gcp-us-west1-1.origin.onrender.com`, également résolu vers l’infrastructure Render/Cloudflare.
- `GET /health` : HTTP 200 ; JSON `"service":"hireflow-api"`, `"status":"ok"`.
- `GET /health/db` : HTTP 200 ; JSON `"service":"hireflow-api"`, `"status":"ok"`, `"database":"connected"`.
- En-têtes utiles : `x-render-origin-server: Render`.

Conclusion niveau applicatif : **un backend HireFlow répond réellement sur cet hôte**, et son propre health check s’identifie comme `hireflow-api`. Ces réponses HTTP ont été observées de manière automatisée pendant H1.0-B.

Preuve manuelle Dashboard complémentaire : le service backend est affiché sous le nom **`ia-assistant-1`**, avec l’URL `https://ia-assistant-1-6gut.onrender.com`. Les health checks backend et base de données y sont également rapportés réussis en HTTP 200. Le nom affiché est donc différent du nom Blueprint `hireflow-api`.

Limites restantes : l’ID Render du service, son workspace et son mode exact de création ou de lien avec le Blueprint restent **UNVERIFIED**. La valeur applicative `"service":"hireflow-api"` ne suffit pas, à elle seule, à établir l’identité plateforme.

### 3.2 Hôte conventionnel du nom Blueprint backend

Hôte comparé, sans aucun paramètre secret :

```text
https://hireflow-api.onrender.com/health
```

Observations H1.0-B :

- DNS : CNAME vers le même origin Render que les autres hôtes testés.
- Premier `GET /health` : aucun octet reçu pendant 25 secondes.
- Second `GET /health` avec attente maximale de 90 secondes : aucun octet reçu ; expiration de `curl` au bout de 90 secondes.

Interprétation prudente :

- Aucun backend HTTP fonctionnel n’a été identifié sur cet hôte conventionnel pendant la fenêtre d’observation.
- Ce résultat ne prouve pas qu’aucun service Render n’existe sous le nom `hireflow-api` : un service suspendu, en échec de démarrage, mal routé ou sous un autre hôte peut produire un résultat différent.
- La résolution DNS seule ne permet pas d’identifier un service Render précis, puisque plusieurs hôtes `.onrender.com` partagent le même CNAME d’origine.

---

## 4. Identité du service AI réellement utilisé

### 4.1 Hôte AI candidat déjà connu

Hôte non sensible déjà documenté et probé lors de H0/H1.0 :

```text
https://hireflow-ai.onrender.com
```

Observations H1.0-B :

- DNS : CNAME vers `gcp-us-west1-1.origin.onrender.com`.
- `GET /health` : HTTP 503.
- Corps : page HTML Render « Service Suspended » / « This service has been suspended. »
- En-tête utile : `x-render-routing: suspend`.
- La réponse n’est pas le JSON Flask attendu : `{"service":"hireflow-ai","status":"ok"}`.

**VERIFIED** : cet hôte candidat est actuellement traité par Render comme suspendu et ne sert pas le health check Flask.

**UNVERIFIED** : il n’est pas établi qu’il s’agit exactement du service Blueprint `hireflow-ai`. Lors de la phase automatisée initiale, l’existence d’un autre service AI sous un nom ou un hôte différent n’était pas encore établie ; la section suivante documente l’identification manuelle ultérieure de `ia-assistant-2`.

### 4.2 Service AI réel identifié manuellement, puis health check automatisé

Les vérifications manuelles du Dashboard Render identifient un service AI distinct de l’hôte candidat suspendu :

| Élément rapporté par le Dashboard | Valeur |
|---|---|
| Nom affiché | `ia-assistant-2` |
| Type | Web Service |
| Runtime | Docker |
| Plan | Free |
| Repository | `nadir302/ia-assistant` |
| Branch | `main` |
| Commit affiché | `342e6cf` |
| URL publique | `https://ia-assistant-2.onrender.com` |
| Déploiement affiché | Live |

Ces métadonnées Dashboard sont classées **MANUAL-VERIFIED**. Elles ne proviennent pas d’un accès automatisé authentifié à Render pendant H1.0-B.

Un contrôle automatisé complémentaire a ensuite été effectué uniquement sur le health check public :

- `GET https://ia-assistant-2.onrender.com/health`
- observation locale enregistrée le 2026-12-13 à 21:54:06+01:00 ;
- en-tête HTTP `Date: Sun, 13 Dec 2026 21:56:22 GMT` ;
- statut HTTP **200** ;
- corps JSON : `{"service":"hireflow-ai","status":"ok"}` ;
- en-tête utile : `x-render-origin-server: gunicorn`.

Ce résultat automatisé **VERIFIED** confirme que l’hôte `ia-assistant-2.onrender.com` sert bien le health check Flask/Gunicorn attendu. Il ne constitue pas un test de `/analyze`.

Le commit déployé affiché, `342e6cf`, est antérieur au HEAD local `94f689d`. Une comparaison Git limitée au répertoire `ai-service` entre ces deux commits ne montre aucune différence de fichiers suivis ; le code AI inspecté au HEAD correspond donc, pour les fichiers suivis du service, au périmètre du commit déployé rapporté. Cette comparaison ne prouve pas à elle seule la configuration runtime ou l’environnement actif du service.

### 4.3 Autre URL AI dans la documentation suivie

La documentation suivie du dépôt contient aussi une forme de remplacement explicite :

```text
https://REPLACE_WITH_AI_URL.onrender.com
```

Cette valeur est présentée comme un placeholder non confirmé, avec la mention de ne pas supposer que l’AI est déployée. Elle ne constitue donc pas l’identité d’un service AI réel.

### 4.4 Conclusion AI révisée

Le service AI réellement utilisé est désormais identifié de manière convergente :

- **service AI déclaré dans le Blueprint** : `hireflow-ai` ;
- **service AI réel rapporté par le Dashboard** : `ia-assistant-2`, Docker, Live, `https://ia-assistant-2.onrender.com` — **MANUAL-VERIFIED** ;
- **health check Flask/Gunicorn de cet hôte** : HTTP 200 avec le JSON attendu — **VERIFIED** par observation automatisée directe.

L’hôte `hireflow-ai.onrender.com` reste, lui, un hôte candidat distinct traité comme suspendu par Render. Son identité exacte et la raison de cette suspension restent **UNVERIFIED**, mais il ne doit plus être confondu avec le service AI réel identifié ci-dessus.

---

## 5. Relation entre `AI_SERVICE_URL` et le service AI

### 5.1 Ce qui est vérifié par le code et le Blueprint

**CODE-VERIFIED** :

- `render.yaml` déclare `AI_SERVICE_URL` sur le service backend `hireflow-api`, avec `sync: false`.
- Le backend lit dynamiquement `AI_SERVICE_URL` à chaque appel AI.
- Sans valeur, le code retombe sur `http://localhost:5000`.
- En mode `NODE_ENV=production`, la validation de démarrage exige la présence de `AI_SERVICE_URL` et rejette les hôtes `localhost`, `127.0.0.1` et `[::1]`.
- Le code construit ensuite la requête vers `${AI_SERVICE_URL}/analyze`.
- Cette validation ne vérifie ni la joignabilité, ni que l’hôte correspond au service AI réel.

### 5.2 Configuration rapportée manuellement depuis le Dashboard Backend

La vérification manuelle de l’environnement du backend rapporte :

- `AI_SERVICE_URL` est **présent** ;
- il pointe vers `https://ia-assistant-2.onrender.com` ;
- `INTERNAL_API_KEY` est **présent** sur le backend.

La valeur de la clé interne n’est ni lue ni reproduite ici.

La présence rapportée dans le Dashboard est classée **MANUAL-VERIFIED**. L’hôte pointé correspond au service AI réel `ia-assistant-2` identifié ci-dessus, dont le health check automatisé retourne HTTP 200.

La relation configurée peut donc être résumée ainsi :

```text
Backend ia-assistant-1
  AI_SERVICE_URL (présent, vérifié manuellement)
  → https://ia-assistant-2.onrender.com
  → service AI ia-assistant-2
```

### 5.3 Ce qui reste non validé

**UNVERIFIED** :

- prise en compte effective de ces variables par le processus backend actuellement déployé, notamment si un redéploiement ultérieur serait nécessaire pour les appliquer ;
- égalité entre la clé backend et la clé AI ;
- réponse réelle du backend ou de Flask à un appel `/analyze` ;
- validation complète de la connexion Backend → AI de bout en bout.

Le backend live et l’AI live répondent séparément à leurs health checks, et l’URL configurée rapportée correspond à l’hôte AI réel. Ces éléments ne suffisent pas à déclarer la connexion Backend → AI entièrement validée : aucun test `/analyze` n’a été effectué.

Les scénarios initiaux dans lesquels le backend pointerait vers l’hôte candidat suspendu `hireflow-ai.onrender.com` ou utiliserait le repli local sont donc remplacés, pour la configuration rapportée du Dashboard, par la cible `https://ia-assistant-2.onrender.com`.

---

## 6. Présence des variables internes requises

Aucune valeur de secret n’a été lue ni affichée. Le tableau ci-dessous distingue la déclaration Blueprint/code, les présences rapportées manuellement depuis le Dashboard et les points toujours **UNVERIFIED**.

| Variable | Déclarée / requise par le code | Présence ou état réel rapporté |
|---|---|---|
| `AI_SERVICE_URL` | Déclarée sur le backend dans `render.yaml` avec `sync: false` ; requise en production par la validation backend. | **MANUAL-VERIFIED** : présent et orienté vers `https://ia-assistant-2.onrender.com` |
| `INTERNAL_API_KEY` backend | Déclarée sur le backend avec `sync: false` ; la validation backend exige une valeur d’au moins 16 caractères en production. | **MANUAL-VERIFIED** : présent ; valeur non affichée |
| `INTERNAL_API_KEY` AI | Déclarée sur `hireflow-ai` dans le Blueprint avec `sync: false` ; Flask l’utilise pour protéger `/analyze`. | **MANUAL-VERIFIED** : présent sur le service AI selon la vérification manuelle ; valeur non affichée |
| Égalité des clés backend et AI | Nécessaire au fonctionnement de `/analyze` ; comparaison faite en temps constant côté Flask. | **UNVERIFIED** — aucune comparaison explicite n’a été effectuée |
| `NODE_ENV` backend | Déclarée à `production` dans le Blueprint ; conditionne la validation stricte du backend. | **UNVERIFIED** sur le service live `ia-assistant-1` |
| `FLASK_ENV` AI | Déclarée à `production` dans le Blueprint et dans l’image Docker. | **UNVERIFIED** comme variable effectivement active sur `ia-assistant-2` |
| `PORT` AI | Fournie par l’environnement d’exécution et consommée par Gunicorn/`app.py`. | Binding fonctionnel indirectement **VERIFIED** par le health check HTTP 200 ; variable elle-même non inspectée |

La présence locale d’un éventuel fichier `.env` n’a pas été utilisée comme preuve de configuration Render.

---

## 7. Événements, journaux Render et raison de la suspension

### 7.1 Accès tentés

**VERIFIED** pour l’environnement d’audit :

- Render CLI absente.
- Aucune variable de token Render configurée dans l’environnement d’audit.
- Ouverture du dashboard Render : redirection vers la page de connexion.
- Aucune session authentifiée n’a été utilisée ; aucun identifiant ou secret n’a été saisi.

En conséquence, lors de la phase automatisée initiale, aucun événement Render, aucun journal de déploiement, aucun journal Flask/Gunicorn et aucune raison administrative de suspension n’ont pu être consultés directement. Les vérifications manuelles ultérieures du Dashboard ont identifié les services `ia-assistant-1` et `ia-assistant-2`, l’URL AI configurée et la présence des clés internes, mais n’ont fourni ni événement de suspension ni journal permettant d’expliquer l’hôte candidat suspendu.

### 7.2 Preuve live disponible

**VERIFIED** :

- `GET https://hireflow-ai.onrender.com/health` retourne HTTP 503.
- Le corps est la page Render « Service Suspended ».
- L’en-tête `x-render-routing: suspend` indique un routage Render vers un service suspendu.

### 7.3 Raison de la suspension

**UNVERIFIED**.

Les observations publiques et les informations manuelles fournies ne permettent pas de distinguer entre :

- suspension manuelle du service ;
- suppression ou non-déploiement du service correspondant à l’hôte candidat ;
- action de la plateforme ;
- limite de compte, de facturation ou de plan ;
- échec ayant conduit à la suspension ou à l’absence de routage sain ;
- hôte candidat différent du service AI réellement configuré.

Aucun événement ou journal accessible ou fourni ne documente la cause pendant H1.0-B. Cette suspension concerne désormais l’hôte candidat `hireflow-ai.onrender.com`, distinct du service AI réel `ia-assistant-2` identifié manuellement et confirmé en santé par observation automatisée.

---

## 8. Comparaison synthétique Blueprint / réel

| Élément | Blueprint `render.yaml` | Réel observé / rapporté | Statut |
|---|---|---|---|
| Backend | Service Node `hireflow-api` | Service affiché `ia-assistant-1` à `https://ia-assistant-1-6gut.onrender.com` ; health et health DB HTTP 200 | Nom et URL **MANUAL-VERIFIED** ; health **VERIFIED** en automatisé |
| Backend sur hôte conventionnel `hireflow-api.onrender.com` | Nom de service déclaré | Aucune réponse HTTP sous 25 s puis sous 90 s sur `/health` | Aucun backend fonctionnel identifié sur cet hôte ; existence Render **UNVERIFIED** |
| AI réel | Service Docker `hireflow-ai` | Service affiché `ia-assistant-2`, Docker, Free, Live, `https://ia-assistant-2.onrender.com` ; health Flask HTTP 200 | Métadonnées **MANUAL-VERIFIED** ; health **VERIFIED** en automatisé |
| AI sur hôte candidat historique | Nom Blueprint `hireflow-ai` | `https://hireflow-ai.onrender.com/health` en HTTP 503 Render suspendu | Suspension de l’hôte **VERIFIED** ; identité et raison **UNVERIFIED** |
| `AI_SERVICE_URL` | Nom déclaré côté backend, `sync: false` | Présent et orienté vers `https://ia-assistant-2.onrender.com` selon le Dashboard backend | **MANUAL-VERIFIED** ; application runtime par le processus déployé **UNVERIFIED** |
| Clés internes | Noms déclarés des deux côtés, `sync: false` | Présentes côté backend et côté AI selon les vérifications manuelles ; valeurs non affichées | Présence **MANUAL-VERIFIED** ; égalité **UNVERIFIED** |
| Événements/journaux Render | Non contenus dans le dépôt | Aucun événement ni journal de suspension fourni ou consulté automatiquement | **UNVERIFIED** |

---

## 9. Informations encore inconnues

- IDs Render, workspace et mode exact de création des services `ia-assistant-1` et `ia-assistant-2`.
- Lien de création ou de synchronisation entre ces services manuels et le Blueprint `render.yaml`.
- Prise en compte effective, par le processus backend actuellement déployé, de `AI_SERVICE_URL` et des autres variables affichées dans le Dashboard.
- Égalité explicite entre `INTERNAL_API_KEY` backend et `INTERNAL_API_KEY` AI.
- Mode réel du backend live (`NODE_ENV`) et ensemble exact de ses variables de production.
- Comportement réel de `POST /analyze` et de la connexion Backend → AI de bout en bout.
- Identité exacte de l’hôte candidat suspendu `hireflow-ai.onrender.com` et raison documentée de sa suspension.
- Événements Render et journaux de déploiement ou de démarrage des services réels.

---

## 10. Corrections envisageables — non appliquées

Les actions suivantes sont seulement des options ou prérequis à autoriser séparément. Aucune n’a été exécutée pendant la finalisation H1.0-B.

1. **Clore les derniers points de configuration sans exposer de secret**
   - Comparer explicitement les clés internes backend et AI par un moyen qui n’affiche aucune valeur, par exemple une empreinte non réversible calculée dans Render ou une vérification opérateur confirmant l’égalité.
   - Confirmer que le processus backend actuellement déployé a bien pris en compte l’environnement affiché ; à défaut, déterminer si un redéploiement serait nécessaire.

2. **Documenter la source de vérité des services**
   - Conserver `ia-assistant-1` et `ia-assistant-2` comme services réels documentés, ou décider ultérieurement d’un alignement avec les noms du Blueprint.
   - Ne pas lancer de Blueprint Sync sans analyse préalable de l’impact sur les services existants.

3. **Traiter séparément l’hôte candidat suspendu**
   - Identifier, seulement si nécessaire, le service correspondant à `hireflow-ai.onrender.com` et la raison de sa suspension.
   - Ne pas confondre cet hôte avec le service AI réel `ia-assistant-2`, actuellement Live selon le Dashboard et joignable en `/health`.

4. **Préparer un test contrôlé Backend → AI, sans l’effectuer en H1.0-B**
   - Obtenir une autorisation distincte pour un appel authentifié `POST /analyze`.
   - Utiliser uniquement un compte, une candidature et un CV synthétiques autorisés.
   - Prévoir l’observation des journaux backend et AI, des codes d’erreur et l’absence de données personnelles réelles.
   - Prévoir le nettoyage ou la conservation explicitement autorisés des données de test.

5. **Durcir ultérieurement, dans une phase de code séparée**
   - Exécuter la validation de la clé Flask également sous Gunicorn.
   - Envisager un contrôle de démarrage ou de santé sur la joignabilité réelle de l’AI.
   - Aucun de ces durcissements n’est nécessaire pour constater les identités et la configuration rapportées en H1.0-B.

---

## 11. Conclusion H1.0-B

- Le backend réel est le service Dashboard **`ia-assistant-1`**, joignable à `https://ia-assistant-1-6gut.onrender.com` ; ses health checks applicatif et base de données ont été observés en HTTP 200.
- Le service AI réel est le service Dashboard **`ia-assistant-2`**, Web Service Docker Free Live, à `https://ia-assistant-2.onrender.com`. Son health check Flask/Gunicorn a été observé automatiquement en HTTP 200 avec `{"service":"hireflow-ai","status":"ok"}`.
- Selon la vérification manuelle du Dashboard, `AI_SERVICE_URL` backend est présent et pointe vers `https://ia-assistant-2.onrender.com` ; les clés internes backend et AI sont présentes, sans valeur affichée.
- L’hôte candidat historique `https://hireflow-ai.onrender.com/health` reste suspendu au niveau du routage Render, mais il ne doit plus être confondu avec le service AI réel identifié.
- L’égalité des clés internes, la prise en compte runtime de l’environnement backend et le comportement de `/analyze` restent **UNVERIFIED**. La connexion Backend → AI n’est donc pas déclarée entièrement validée.

Aucun changement de variable, aucun redéploiement, aucun Blueprint Sync, aucune création ou suppression de service, aucun appel `/analyze`, aucune modification de code et aucune modification de base de données n’ont été effectués pendant la finalisation H1.0-B.

**STOP — attendre une autorisation explicite avant toute correction ou tout test contrôlé de `/analyze`.**
