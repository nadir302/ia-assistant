# H1.0-D — Read-Only Database Connectivity Diagnostic

| Champ | Valeur |
|---|---|
| Phase | **H1.0-D — READ-ONLY DATABASE CONNECTIVITY DIAGNOSTIC** |
| Mode | **Strictement lecture seule** |
| Date des observations | 2026-12-13 |
| Branche inspectée | `main` |
| HEAD inspecté | `94f689d` |
| Requêtes live effectuées | Uniquement `GET /health` et `GET /health/db` publics |
| Test candidat / appel `/analyze` | **Aucun** |
| Migration ou écriture en base | **Aucune** |
| Valeurs `DATABASE_URL` / `DIRECT_URL` affichées ou enregistrées | **Aucune** |
| Fichier créé par cette phase | `docs/H1_0_D_DATABASE_CONNECTIVITY_AUDIT.md` uniquement |

> Classification :
> - **CODE-VERIFIED** : confirmé par inspection du code ou de la configuration Prisma.
> - **HTTP-VERIFIED** : confirmé par une réponse HTTP publique observée pendant H1.0-D.
> - **DATABASE-VERIFIED** : connectivité base de données directement confirmée au moment indiqué, soit par `/health/db` côté backend déployé, soit par le statut Prisma consultatif exécuté depuis l’environnement local d’audit.
> - **UNVERIFIED** : non observable avec les accès disponibles, ou cause qui ne peut pas être établie sans journaux et métadonnées supplémentaires.

---

## 1. Objet et méthode

Ce diagnostic vérifie uniquement la connectivité PostgreSQL/Neon du backend HireFlow après les timeouts observés pendant H1.0-C.

Méthode appliquée :

1. lecture du code des endpoints de santé ;
2. lecture de la configuration Prisma et du client Prisma, sans afficher de valeur secrète ;
3. contrôle de présence par noms uniquement dans l’environnement local d’audit ;
4. exécution de `prisma migrate status`, commande consultative, avec sortie filtrée pour ne pas exposer d’identifiant de connexion ;
5. examen des fichiers journaux backend locaux disponibles ;
6. deux requêtes `GET` publiques chronométrées vers `/health` et `/health/db`.

Aucune modification de code, de configuration Render ou Vercel, de service, de schéma ou de donnée n’a été effectuée.

---

## 2. Ce que vérifient réellement les endpoints

Source : `backend/src/routes/health.ts`, monté sur `/health` dans `backend/src/index.ts`.

### 2.1 `GET /health`

**CODE-VERIFIED**

Le handler :

- ne requiert pas d’authentification ;
- ne lance aucune requête SQL dans le handler ;
- retourne uniquement :

```json
{
  "service": "hireflow-api",
  "status": "ok",
  "timestamp": "..."
}
```

Une réponse HTTP 200 à `/health` prouve donc, au moment de la requête, que :

- le routage HTTP atteint le backend ;
- le processus Express répond ;
- le handler de santé s’exécute.

Elle ne prouve rien, à elle seule, sur PostgreSQL/Neon.

À l’inverse, un timeout sur `/health` ne peut pas être attribué à l’exécution d’une requête SQL dans ce handler, puisqu’il n’y en a pas.

### 2.2 `GET /health/db`

**CODE-VERIFIED**

Le handler :

- ne requiert pas d’authentification ;
- exécute `prisma.$queryRaw\`SELECT 1\`` ;
- en cas de succès, retourne HTTP 200 avec `"database":"connected"` ;
- en cas d’exception Prisma ou de requête échouée, retourne HTTP 503 avec `"database":"disconnected"`.

Une réponse HTTP 200 à `/health/db` prouve donc qu’au moment de l’appel :

- le backend déployé a pu obtenir une connexion Prisma ;
- la requête triviale `SELECT 1` a réussi.

Elle ne prouve pas à elle seule :

- que toutes les migrations sont appliquées ;
- que les permissions d’écriture fonctionnent ;
- que le pool reste sain dans la durée ;
- qu’aucun timeout transitoire ne peut survenir ultérieurement.

Si le processus ou le routage est indisponible, `/health/db` peut expirer avant même que Prisma ne tente la requête ; un timeout sur cet endpoint n’est donc pas, sans journaux, une preuve de panne PostgreSQL.

---

## 3. Cohérence locale de la configuration Prisma

### 3.1 Schéma et client Prisma

**CODE-VERIFIED**

- `backend/prisma/schema.prisma` déclare le provider `postgresql`.
- L’URL runtime est référencée par `env("DATABASE_URL")`.
- L’URL directe de migration est référencée par `env("DIRECT_URL")`.
- `backend/src/lib/prisma.ts` :
  - en environnement de test, peut utiliser `DATABASE_URL_TEST` lorsqu’il est défini ;
  - sinon, construit explicitement le client avec `DATABASE_URL` lorsqu’elle est présente ;
  - limite les journaux Prisma à `error` hors développement.
- La validation de production du backend exige les noms `DATABASE_URL` et `DIRECT_URL` parmi les variables requises.
- Le fichier `migration_lock.toml` déclare le provider `postgresql`.
- Le backend utilise Prisma et `@prisma/client` en version `^5.17.0`.

Aucune valeur d’URL ou d’identifiant n’a été lue dans le rapport ni reproduite.

### 3.2 Présence par noms uniquement

Dans l’environnement local d’audit, par noms seulement :

| Nom | Présent dans `backend/.env` | Présent dans l’environnement du processus d’audit |
|---|---:|---:|
| `DATABASE_URL` | Oui | Non |
| `DIRECT_URL` | Oui | Non |
| `DATABASE_URL_TEST` | Oui | Non |
| `DIRECT_URL_TEST` | Non | Non |

Cette présence locale ne prouve pas la présence ni la valeur des variables dans le service Render `ia-assistant-1`. Elle établit seulement la cohérence des noms attendus par le schéma, le client et les tests locaux.

### 3.3 Migrations suivies localement

**CODE-VERIFIED**

Six répertoires de migration sont présents :

1. `20261205081611_init`
2. `20261205140445_add_application_snapshot_fields`
3. `20261205165026_add_ai_analysis_payload`
4. `20261205201027_add_status_history_note`
5. `20261206000000_add_filestore`
6. `20261210000000_add_role_based_onboarding`

---

## 4. État des migrations — contrôle consultatif

Commande exécutée depuis `backend/` :

```text
npx prisma migrate status
```

Résultat filtré, sans identifiant de connexion :

| Contrôle | Résultat |
|---|---|
| Code de sortie | `0` |
| Texte « Database schema is up to date » présent | Oui |
| Texte indiquant une migration en attente | Non |
| Texte d’erreur de connectivité détecté dans la sortie filtrée | Non |

Classification : **DATABASE-VERIFIED** pour le client local d’audit vers la base référencée par la configuration locale du backend.

Interprétation limitée :

- la connexion Prisma consultative a réussi depuis l’environnement local d’audit ;
- la base a été reconnue comme à jour par rapport aux migrations locales ;
- aucune migration n’a été appliquée ou modifiée par cette commande ;
- ce contrôle ne prouve pas que le processus Render utilise les mêmes valeurs d’environnement ni qu’il peut toujours atteindre la base à tout instant.

---

## 5. Résultats des contrôles HTTP publics

Chaque endpoint demandé a été appelé une fois pendant H1.0-D, avec une attente maximale de 60 secondes.

| Endpoint | Date HTTP de réponse | Durée totale mesurée par `curl` | Statut HTTP | Réponse utile |
|---|---|---:|---:|---|
| `GET https://ia-assistant-1-6gut.onrender.com/health` | `Sun, 13 Dec 2026 22:04:29 GMT` | 0,345 s | **200** | `{"service":"hireflow-api","status":"ok","timestamp":"2026-12-13T22:04:29.421Z"}` |
| `GET https://ia-assistant-1-6gut.onrender.com/health/db` | `Sun, 13 Dec 2026 22:04:30 GMT` | 0,918 s | **200** | `{"service":"hireflow-api","status":"ok","database":"connected","timestamp":"2026-12-13T22:04:30.379Z"}` |

Classification :

- `/health` HTTP 200 : **HTTP-VERIFIED**.
- `/health/db` HTTP 200 avec `SELECT 1` réussi côté backend déployé : **HTTP-VERIFIED** et **DATABASE-VERIFIED** au moment de l’appel.

Contraste avec H1.0-C :

- pendant H1.0-C, les deux endpoints backend avaient expiré après 30 secondes sans réponse ;
- pendant H1.0-D, les deux endpoints ont répondu en moins d’une seconde.

Ce contraste est observé, mais sa cause n’est pas établie par les seules réponses HTTP.

---

## 6. Journaux backend examinés

### Journaux locaux disponibles

Les fichiers backend locaux suivants ont été inventoriés :

- `tmp_be_out.log` : 52 octets, dernière écriture le 2026-12-05 ;
- `tmp_be_err.log` : 0 octet, dernière écriture le 2026-12-05.

Un comptage par motifs d’erreurs Prisma ou de connectivité dans ces fichiers n’a produit aucun résultat. Aucune ligne de journal n’est reproduite.

Ces fichiers sont des journaux locaux anciens, pas les journaux du service Render de production. Ils ne permettent donc ni de confirmer ni d’infirmer un incident Render ou Neon pendant H1.0-C.

### Journaux Render de production

**UNVERIFIED** — aucun journal Render authentifié n’était accessible dans cette session et aucun journal de production n’a été fourni pour H1.0-D. Aucun service n’a été modifié pour y accéder.

---

## 7. Causes possibles des timeouts observés pendant H1.0-C

### Ce qui est établi

- **CODE-VERIFIED** : `/health` n’exécute pas de requête en base.
- **HTTP-VERIFIED** : pendant H1.0-C, `/health` et `/health/db` ont tous deux expiré après 30 secondes sans réponse.
- **HTTP-VERIFIED / DATABASE-VERIFIED** : pendant H1.0-D, `/health` a répondu en 0,345 seconde et `/health/db` a réussi son `SELECT 1` en 0,918 seconde.
- **DATABASE-VERIFIED** : le contrôle Prisma consultatif local a ensuite confirmé une base joignable et un schéma à jour, sans qu’aucune écriture ne soit effectuée.

Conclusion intermédiaire : les timeouts de H1.0-C ne constituent pas une preuve de panne PostgreSQL. Le timeout simultané de `/health`, qui ne touche pas la base, pointe vers un problème ou un délai situé avant ou pendant la réponse du processus backend, plutôt que vers l’exécution SQL elle-même.

### Hypothèses non établies

Les causes suivantes restent **UNVERIFIED** et ne sont pas présentées comme des faits :

- instance Render en démarrage à froid ou en cours de réactivation au moment de H1.0-C ;
- instance temporairement indisponible, en redémarrage ou mal routée ;
- délai transitoire de réseau, DNS, TLS ou edge ;
- processus backend momentanément occupé ou non responsive ;
- établissement de connexion Prisma ou transitoire Neon uniquement pertinent pour `/health/db`, sans expliquer à lui seul le timeout de `/health`.

Sans journaux Render synchronisés avec les heures des timeouts, aucune de ces hypothèses ne peut être retenue comme cause confirmée.

---

## 8. Risques identifiés

1. **Disponibilité transitoire du backend**  
   Des timeouts de 30 secondes ont été observés pendant H1.0-C, puis une réponse normale pendant H1.0-D. Une seule série de contrôles réussis ne garantit pas une disponibilité continue.

2. **Surface de diagnostic limitée de `/health/db`**  
   Le contrôle se limite à `SELECT 1`. Il ne vérifie ni les migrations, ni les permissions d’écriture, ni la santé durable du pool.

3. **Divergence possible entre environnement local et runtime Render**  
   Le statut Prisma local ne prouve pas que le service Render utilise les mêmes variables ou le même chemin réseau au moment d’un incident.

4. **Endpoints de santé publics**  
   `/health` et `/health/db` exposent l’état de service et de connexion sans authentification. Le contenu observé est limité et ne contient pas de secret, mais cet état reste une information d’exploitation publique.

5. **Diagnostic d’erreur peu détaillé côté `/health/db`**  
   En cas d’échec SQL, le handler retourne un état générique sans détail. Cela limite l’exposition d’information, mais rend l’analyse des causes dépendante des journaux serveur.

---

## 9. Vérifications manuelles restant nécessaires

1. **Journaux Render du service backend `ia-assistant-1`**
   - autour des timeouts de H1.0-C et des réponses réussies de H1.0-D ;
   - codes HTTP, démarrages, redémarrages, suspensions, mises en veille ou erreurs Prisma ;
   - aucun secret ni URL de connexion ne doit être copié dans un rapport.

2. **État de déploiement Render**
   - service réellement en ligne au moment des timeouts ;
   - commit déployé et date de déploiement ;
   - prise en compte runtime des variables par nom uniquement.

3. **Métriques ou statut Neon**
   - incidents ou maintenance sur la fenêtre concernée ;
   - limites de connexions ou saturation éventuelle ;
   - sans reproduire d’identifiant de connexion.

4. **Surveillance ultérieure autorisée**
   - répéter les health checks uniquement dans le cadre d’une surveillance explicitement autorisée ;
   - conserver les durées et statuts sans transformer un timeout isolé en diagnostic de panne base de données.

---

## 10. Conclusion

Au moment des contrôles H1.0-D :

- le backend déployé répondait en HTTP 200 sur `/health` ;
- `/health/db` a réussi le `SELECT 1` Prisma en HTTP 200 ;
- le contrôle Prisma consultatif local a confirmé une base joignable et un schéma à jour ;
- aucune migration en attente n’a été signalée par la sortie filtrée.

Les timeouts de H1.0-C ne démontrent pas une panne PostgreSQL, en particulier parce que `/health` ne touche pas la base. Leur cause précise reste **UNVERIFIED** faute de journaux Render et Neon synchronisés.

Aucun code, aucune configuration, aucune variable, aucun service et aucune donnée n’ont été modifiés. Aucune migration, aucun redémarrage, aucun redéploiement et aucun test candidat ou `/analyze` n’ont été effectués.

**STOP — attendre une autorisation explicite avant toute correction ou vérification supplémentaire.**
