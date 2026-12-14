# Diagnostic `CV_SNAPSHOT_MISSING` — cohérence upload → snapshot → analyse

| Champ | Valeur |
|---|---|
| Objet | Expliquer le 400 répété sur `POST /api/applications/:id/analyze` (capture console de l'opérateur, 2026-12-14) |
| Périmètre | Lecture seule : code actuel, réponses HTTP publiques, configuration repo. **Aucun correctif, aucune migration, aucun redéploiement, aucun `/analyze`** |
| Référence | `bed4bb0` (préparation validation) ; backend déployé présumé `main` |

> Aucun secret n'apparaît dans ce document. Les requêtes SQL proposées au §5
> sont des `SELECT` en lecture seule, à exécuter par l'opérateur uniquement.

---

## 1. Correspondance symptôme → code (vérifiée dans le code actuel)

| Erreur observée | Seule source 400 de la route | Code de réponse attendu |
|---|---|---|
| `POST /api/applications/:id/analyze` → 400 (×3) | `applications.ts:568-571` : `storage.exists(cvSnapshot)` faux → `CV_SNAPSHOT_MISSING` | `CV_SNAPSHOT_MISSING` (« snapshot is missing ») — l'appel IA n'est **jamais atteint** |
| `POST /api/applications` → 400 | création de candidature : `VALIDATION_ERROR`, `FILE_TOO_LARGE`, `INVALID_FILE_TYPE`, `JOB_NOT_OPEN`, `JOB_EXPIRED`, `INVALID_CV`, ou **`CV_FILE_MISSING`** (`applications.ts:159`, fichier du CV sélectionné introuvable) | lire `error.code`/`fields` dans la réponse |
| `GET /api/jobs/mine` → 401 | `authenticate` : session absente/expirée (`jobs.ts:161`) | `UNAUTHORIZED` — **reproduit aujourd'hui** sans session (§4) |
| 404 (URL tronquée du collage) | ex. `GET /:id/analysis` ou `NOT_FOUND` générique | indéterminé sans l'URL |
| `AbortError: play()` | interruption d'un élément média du frontend | bruit bénin, sans rapport API |

La répétition du même 400 sur `analyze` (3 clics, même candidature) plaide
pour un snapshot **durablement absent**, pas une erreur transitoire.

## 2. La chaîne de stockage (le défaut de cohérence)

Trois écritures/lectures qui ne passent **pas toutes** par la même abstraction :

1. **Upload CV profil** (`candidates.ts:99-100`, `116`) : `fs.writeFileSync`
   direct sur le disque (`uploads/cvs/<uuid>.pdf`), `CV.filePath` = chemin
   disque absolu. **Ignore `STORAGE_DRIVER`.**
2. **Création de candidature** (`applications.ts:136-166`) :
   - upload direct d'un fichier → `storage.save(...)` (pilote courant) ;
   - CV existant sélectionné → lecture **`fs.readFileSync(cv.filePath)`**
     (disque uniquement, `:158-161`) — plante en 400 `CV_FILE_MISSING` si le
     fichier profil est un chemin disque disparu, ou si `filePath` est une
     clé base de données (pilote postgres à l'upload profil… impossible ici
     puisque l'upload profil est toujours disque : le risque est la perte) ;
   - **snapshot** → `storage.save(cvBuffer, cvSnapshotDir, '.pdf')`
     (`:165`), valeur stockée dans `Application.cvSnapshot`.
3. **Analyse** (`applications.ts:568-572`) : `storage.exists(cvSnapshot)` puis
   `storage.read(cvSnapshot)` via le pilote **actuel**.

Le pilote (`storage.ts:74-80`) est choisi **une fois au démarrage du
processus** depuis `STORAGE_DRIVER` (défaut `disk`) et n'a aucune migration
automatique entre formats :

| Pilote à l'écriture du snapshot | Valeur de `cvSnapshot` | Lecture si le pilote a changé depuis |
|---|---|---|
| `disk` | chemin absolu disque (`.../uploads/cv-snapshots/<uuid>.pdf`) | en mode `postgres`, `exists()` cherche cette chaîne comme **clé** `FileStore` → introuvable → **400** |
| `postgres` | clé `.../uploads/cv-snapshots/<uuid>.pdf` en table `FileStore` (bytea) | en mode `disk`, `fs.existsSync(clé)` vise un fichier inexistant → **400** |

## 3. Scénarios candidats (à départager par les contrôles du §5)

| # | Scénario | Signature |
|---|---|---|
| S1 | Pilote changé entre création de la candidature et analyse (ex. `disk` → `postgres` via variable + redéploiement) | snapshot présent dans l'ancien format, invisible dans le nouveau |
| S2 | Pilote `disk` constant, **disque éphémère perdu** au redéploiement/redémarrage (plan gratuit Render : système de fichiers non persistant, et aucun disque persistant déclaré dans `render.yaml`) | fichiers `uploads/` disparus après un déploiement ; la ligne DB survit |
| S3 | Ligne `FileStore` absente (driver `postgres` mais snapshot écrit avant la migration `add_filestore`, base différente, ou suppression) | clé postgres sans ligne |
| S4 | `cvSnapshot` null/vide (candidatures antérieures à la migration snapshot) | valeur nulle en base |

S1 et S2 sont les plus cohérents avec les symptômes conjoints (analyze 400
**et** un possible `CV_FILE_MISSING` au POST candidature si le fichier profil
disque a disparu lors du même événement).

## 4. Réponses HTTP réelles vérifiées aujourd'hui (lecture seule)

Hôte backend déployé `ia-assistant-1-6gut.onrender.com` :

| Requête (sans identifiants) | Résultat | Lecture |
|---|---|---|
| `GET /health` | **200** en 0,4 s (13:59 UTC, service chaud) | processus en ligne |
| `GET /api/jobs/mine` | **401** `UNAUTHORIZED` | route + middleware d'auth vivants, identiques au code |
| `GET /api/applications` | **401** `UNAUTHORIZED` | idem |

Aucun `POST /analyze` n'a été émis (interdit dans ce périmètre) : la branche
400 `CV_SNAPSHOT_MISSING` est établie par le code, pas re-déclenchée.

**`STORAGE_DRIVER` effectif en production : toujours UNVERIFIED.** Éléments :
le Blueprint (`render.yaml:26-27`) déclare `postgres` pour `hireflow-api`,
mais les services live portent d'autres noms (`ia-assistant-1/2`) — le
Blueprint n'est pas nécessairement appliqué ; en local la variable est absente
(défaut `disk`). Aucune lecture externe ne tranche : seul le Dashboard (ou une
requête base de données de l'opérateur) le peut.

## 5. Contrôles discriminants proposés (opérateur, lecture seule)

1. Dashboard backend : valeur effective de `STORAGE_DRIVER` (+ date de
   déploiement vs date de création de la candidature en cause).
2. Requêtes **SELECT uniquement** sur la base de production (aucune écriture) :

```sql
select "createdAt", "cvSnapshot" is not null as has_snapshot
from "Application" where id = '<id de la candidature en échec>';

select count(*) from "FileStore";

select left(key, 40) as key_prefix, count(*) from "FileStore" group by 1;
```

   - `has_snapshot = false` → S4 ; snapshot présent + `FileStore` vide →
     S1 (format disque lu en mode postgres) ; préfixes de clés en chemins
     absolus → snapshots écrits en mode `disk`.
3. Comparer l'heure de création de la candidature aux dates de déploiement
   visibles dans le Dashboard : une création avant le dernier redéploiement
   avec pilote `disk` = S2 très probable.

## 6. Correctifs possibles (présentés, **aucun appliqué** — autorisation distincte requise)

| # | Correctif | Effet | Limite |
|---|---|---|---|
| F1 | Fixer `STORAGE_DRIVER=postgres` sur le backend déployé + redéployer | Les **futurs** snapshots/CV via `storage` persistent en base | Les snapshots disque déjà perdus ne reviennent pas ; les uploads profil `fs` restent sur disque |
| F2 | Unifier les uploads profil sur l'abstraction `storage` (supprimer `fs` direct dans `candidates.ts` et la relecture `fs` d'`applications.ts`) | Cohérence upload→snapshot→analyse quel que soit le pilote | Changement de code backend + tests ; ne ressuscite pas les fichiers perdus |
| F3 | Re-snapshot de secours à l'analyse si le fichier profil existe encore (re-créer le snapshot depuis `CV.filePath`) | Récupère les candidatures dont le CV profil survit | Sémantique « snapshot immuable » modifiée — décision produit requise |
| F4 | Attacher un disque persistant Render (plan supérieur) | Le mode `disk` redevient durable | Coût/forfait ; F1+F2 restent préférables |

Séquence recommandée si autorisation : contrôles §5 → F1 (config) →
F2 (code, sur branche, tests) → re-upload des CV affectés par leurs candidats
→ test `/analyze` contrôlé (`docs/ANALYZE_TEST_PLAN.md`).

**STOP — diagnostic uniquement. Aucun correctif, aucune migration, aucun
redéploiement et aucun changement de clé n'a été effectué.**
