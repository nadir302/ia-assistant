# Diagnostic `CV_FILE_MISSING` — upload candidat vs soumission de candidature

| Champ | Valeur |
|---|---|
| Objet | Expliquer le 400 `CV_FILE_MISSING` confirmé en production (soumission de candidature) |
| Périmètre | **Lecture seule** : code actuel, preuves déjà établies. Aucun correctif appliqué |
| Référence | `docs/CV_SNAPSHOT_DIAGNOSTIC.md` (scénarios S1–S4 du snapshot) |

> Synthèse : le même défaut de cohérence P0-5 produit deux 400 selon le
> chemin — `CV_FILE_MISSING` à la **soumission** (lecture `fs` seule) et
> `CV_SNAPSHOT_MISSING` à l'**analyse** (lecture via l'abstraction, pilote
> éventuellement différent de celui d'écriture). Le nouvel incident prouve
> que l'état affecté est **actuel en production**, pas seulement historique.

---

## 1. Condition exacte du `CV_FILE_MISSING`

Unique émission dans le code (`applications.ts:158-161`), branche
« CV existant sélectionné » (`cvId` sans fichier joint) de
`POST /api/applications` :

```ts
if (!fs.existsSync(cv.filePath)) {
  return res.status(400).json({ error: { code: 'CV_FILE_MISSING', ... } })
}
cvBuffer = fs.readFileSync(cv.filePath)
```

La lecture est un **accès disque direct** (`fs`), sans passer par
l'abstraction `storage` ni tenir compte du pilote. Elle échoue si
`cv.filePath` n'est pas un chemin de fichier présent sur le disque courant.

## 2. Les deux chemins d'écriture d'un CV (valeurs de `filePath` incompatibles)

| Site de création | Mécanisme | `filePath` stocké si pilote `disk` | si pilote `postgres` |
|---|---|---|---|
| Upload profil `POST /api/candidates/me/cvs` (`candidates.ts:99-100,116`) | `fs.writeFileSync` **direct, toujours disque** | chemin absolu `…/uploads/cvs/<uuid>.pdf` | **idem** (le pilote est ignoré sur ce chemin) |
| Upload direct à la candidature (`applications.ts:139-145`) | `storage.save(...)` via l'abstraction | chemin absolu disque | **clé `FileStore`** (`…/uploads/cvs/<uuid>.pdf` sans barre initiale, octets en base) |

`CV.filePath` est une chaîne non nullable au schéma ; aucun des deux sites
ne garantit le format attendu par le lecteur de l'autre.

## 3. Matrice de cohérence upload → soumission

| Origine du CV | Pilote à la soumission | Résultat à `fs.existsSync(filePath)` |
|---|---|---|
| Profil (toujours disque) | fichier présent sur le disque courant | OK |
| Profil (toujours disque) | fichier perdu (disque éphémère après redéploiement — famille **S2**) | **400 `CV_FILE_MISSING`** |
| Upload direct, pilote `disk` à la création | fichier présent | OK |
| Upload direct, pilote `disk` | fichier perdu (S2) | **400** |
| Upload direct, pilote `postgres` à la création | **tout pilote** | **400 déterministe** : `filePath` est une clé base, aucun fichier à ce chemin relatif/absolu |
| Upload direct, pilote `postgres` | — (lecture via `storage.read` si le code passait par l'abstraction) | serait OK — ce n'est pas le cas du code actuel |

Le dernier cas est le plus grave structurellement : **même avec un pilote
`postgres` stable du début à la fin**, tout CV créé par upload direct devient
inutilisable dès qu'on le re-sélectionne pour une autre candidature.

## 4. Comparaison avec `CV_SNAPSHOT_MISSING`

| Aspect | `CV_FILE_MISSING` (soumission) | `CV_SNAPSHOT_MISSING` (analyse) |
|---|---|---|
| Point de lecture | `fs.existsSync/readFileSync` direct (`applications.ts:158-161`) | `storage.exists/read` via l'abstraction (`:568-572`) |
| Écriture en cause | `CV.filePath` (upload profil ou upload direct) | `Application.cvSnapshot` (snapshot via `storage.save`, `:165`) |
| Échec si pilote/constants | Fichier absent du disque **ou** `filePath` = clé postgres (toujours) | Format écrit ≠ format lu (S1), perte disque (S2), ligne absente (S3), vide (S4) |
| Étape du parcours | Avant la création de la candidature | Après création, au clic « analyser » |
| Preuve en production | **Confirmée aujourd'hui** (erreur affichée par l'opérateur) | Confirmée par capture console (400 répété) |

**Cause racine commune (P0-5)** : deux mécanismes de stockage aux sémantiques
de `filePath` incompatibles coexistent — `fs` direct partout sauf le snapshot
et l'upload direct, qui passent par une abstraction à deux pilotes — le tout
sur un disque éphémère. Le nouvel incident est la première preuve que le
défaut est **actif en production sur le chemin de soumission**, pas seulement
sur l'analyse.

## 5. Discrimination du cas précis (requête opérateur en lecture seule)

Une requête suffit à classer le CV sélectionné en échec — mêmes règles de
prudence que le pack snapshot (aucun octet, aucun `sha256`, aucune valeur
personnelle ; `filePath` est un chemin technique généré, sans nom d'origine) :

```sql
-- Q6 : format et appariement exact du CV sélectionné
select
  left(c."filePath", 45) as filepath_prefix,
  exists (select 1 from "FileStore" f where f.key = c."filePath") as filestore_match,
  c."createdAt"
from "CV" c
where c.id = '<CV_ID>';
```

| Résultat Q6 | Conclusion |
|---|---|
| Préfixe sans `/` initial + `filestore_match = true` | **Mismatch de pilote déterministe** : les octets sont en base, la relecture `fs` ne les verra jamais → correctif F2 indispensable pour ces CV |
| Préfixe avec `/` initial (chemin disque) | Fichier disque absent ou perdu → famille **S2** (éphemère) ; si un redéploiement est avéré entre `createdAt` du CV et l'échec, S2 fortement étayé |
| Préfixe sans `/` + `filestore_match = false` | Double faute (clé postgres sans ligne) → famille S3 |
| (Variante ampleur, comptages seuls) | `select (left("filePath",1)='/') as disk_format, count(*) from "CV" group by 1;` |

## 6. Stratégie de récupération la plus sûre (proposition — rien n'est appliqué)

1. **Confirmer par Q6** (lecture seule, §5) + relevés du pack snapshot
   (pilote effectif, dates) — classe le cas précis sans rien écrire.
2. **F1 (configuration)** : fixer `STORAGE_DRIVER=postgres` explicitement sur
   le backend déployé + redéployer le backend seul. Protège les **futurs**
   snapshots ; ne répare ni les fichiers disque perdus ni la relecture `fs`
   des CV en clé postgres.
3. **F2 (code, phase distincte autorisée)** : unifier upload profil **et**
   relecture de soumission sur l'abstraction `storage`
   (`storage.save`/`storage.read` partout ; suppression des `fs` directs de
   `candidates.ts` et d'`applications.ts:158-161`), avec tests backend :
   c'est le seul correctif qui supprime la classe de défaut des deux côtés
   (soumission **et** analyse).
4. **Récupération des données existantes** : les octets perdus sur disque
   éphémère sont irrécupérables côté serveur — les candidats concernés
   re-téléversent leur CV ; les CV en clé postgres (sains en base) redeviennent
   sélectionnables dès F2 déployé ; pour une candidature déjà créée dont le
   snapshot manque, la régénération depuis un CV encore lisible relève de
   la décision produit F3 du diagnostic snapshot (immutabilité du snapshot).
5. **Validation** : test contrôlé `/analyze` (plan existant) après F1/F2
   déployés sur autorisation distincte ; re-jeu du parcours
   upload → candidature → analyse sur données synthétiques d'abord.

Aucune migration n'est requise par F1/F2 (`FileStore` existe déjà).

**STOP — diagnostic uniquement. Aucun correctif n'est appliqué ; chaque
étape ci-dessus requiert son autorisation distincte.**
