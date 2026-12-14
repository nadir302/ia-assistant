# Preuves `CV_SNAPSHOT_MISSING` — pack d'exécution opérateur (lecture seule)

| Champ | Valeur |
|---|---|
| Objet | Déterminer le scénario (S1–S4) à l'origine du 400 répété sur `/analyze` |
| Périmètre | **Aucune écriture** : ni code, ni base, ni configuration, ni redéploiement, ni `/analyze` |
| Exécutant requis | **L'opérateur** — voir §1 (l'agent n'a ni accès Dashboard ni vocation à manipuler des credentials de production) |
| Référence | `docs/CV_SNAPSHOT_DIAGNOSTIC.md` (chaîne upload→snapshot→analyse) |

---

## 1. Frontière d'accès (pourquoi les points 1–3 demandés ne sont pas exécutés par l'agent)

- **Dashboard Render** : aucun identifiant n'est disponible à l'agent, et la
  procédure impose de ne jamais demander ni manipuler de secret. L'accès
  Dashboard est donc réservé à l'opérateur (procédure
  `docs/RENDER_OPERATOR_PROCEDURE.md` §1–§3, §5).
- **Base de production** : l'agent ne doit ni lire `DATABASE_URL` de
  production ni s'y connecter. Les requêtes du §3 sont préparées
  prêtes à coller ; leur exécution par l'opérateur (console SQL Neon/Render,
  lecture seule) prend quelques minutes.
- Ce que l'agent a déjà établi sans ces accès : mécanisme complet du défaut
  (diagnostic), santé des deux services (HTTP 200), routes 401 conformes,
  défaut code `disk`, intention Blueprint `postgres`.

## 2. Relevés Dashboard à restituer (non secrets)

Pour le service backend `ia-assistant-1` :

1. Valeur effective de `STORAGE_DRIVER` (ou `absent`) — configuration, pas un secret.
2. Date/heure du **dernier déploiement** et commit affiché.
3. Pour comparaison : date de création de la candidature concernée
   (`appliedAt`, lisible dans l'interface recruteur ou via la requête 1 du §3).

## 3. Requêtes SQL lecture seule (opérateur, base de production, aucune écriture)

Remplacer `<APPLICATION_ID>` par l'identifiant de la candidature en échec
(celui de votre capture console). Colonne vérifiée au schéma Prisma :
`Application.appliedAt` (il n'y a pas de `createdAt` sur ce modèle),
`Application.cvSnapshot` est `String` **non nullable**.

```sql
-- Q1 : la candidature a-t-elle un snapshot, et quand a-t-elle été créée ?
select "appliedAt", ("cvSnapshot" <> '') as has_snapshot
from "Application"
where id = '<APPLICATION_ID>';

-- Q2 : la table FileStore contient-elle des lignes ?
select count(*) from "FileStore";

-- Q3 : formats de clés réellement stockés (préfixes de chemins, jamais les octets)
select left(key, 45) as key_prefix, count(*) as n
from "FileStore"
group by 1
order by n desc;

-- Q4 : appariement EXACT entre le snapshot de cette candidature et FileStore.key
-- (booléens/comptages/horodatage uniquement — jamais bytes, fileName ou sha256)
select
  a."appliedAt",
  (a."cvSnapshot" <> '') as has_snapshot,
  left(a."cvSnapshot", 45) as snapshot_prefix,
  exists (select 1 from "FileStore" f where f.key = a."cvSnapshot") as filestore_match,
  (select count(*) from "FileStore" f where f.key = a."cvSnapshot") as filestore_match_count,
  (select min(f."createdAt") from "FileStore" f where f.key = a."cvSnapshot") as filestore_match_created_at
from "Application" a
where a.id = '<APPLICATION_ID>';

-- Q5 (optionnel) : ampleur — candidatures sans ligne FileStore correspondante, par format
select
  (a."cvSnapshot" like '/%') as disk_format,
  count(*) filter (where f.id is null) as unmatched,
  count(*) as total
from "Application" a
left join "FileStore" f on f.key = a."cvSnapshot"
group by 1;
```

Restituer uniquement : `appliedAt`, `has_snapshot`, les comptages Q2/Q5, les
préfixes Q3, et les champs Q4 (`snapshot_prefix`, `filestore_match`,
`filestore_match_count`, `filestore_match_created_at`). Aucune ligne de
contenu de fichier, aucun `sha256`, aucun `fileName` n'est demandé.

Lecture du préfixe (vérifiée au code, `storage.ts:21,45`) : un snapshot écrit
en mode `disk` vaut un **chemin absolu commençant par `/`** ; un snapshot
écrit en mode `postgres` vaut une clé **sans barre initiale** (les barres
initiales sont retirées à la construction de la clé).

## 4. Détermination du scénario selon les résultats

Grades : **conclusif** = la combinaison observée ne peut s'expliquer que par
ce scénario (code lu) ; **fortement étayé** = scénario dominant, reste une
ambiguïté de calendrier ; **circonstanciel** = compatible mais non discriminant.

| Évidence (Q4 + pilote actuel §2) | Scénario | Grade |
|---|---|---|
| `has_snapshot = false` (`cvSnapshot = ''`) | **S4** — valeur vide (le schéma interdit `null`) | Concluant sur l'état ; mécanisme (écriture ancienne ? manipulation manuelle ?) circonstanciel |
| Préfixe `/…` (écrit `disk`) + `filestore_match = false` + pilote actuel `postgres` | **S1** — snapshot disque invisible au lecteur base | **Conclusif** sur le mismatch de format ; le moment du changement de pilote doit seulement confirmer l'ordre (dates) |
| Préfixe `/…` (écrit `disk`) + `filestore_match = false` + pilote actuel `disk`/absent | **S2** — fichier absent du disque courant | Concluant sur l'absence ; perte éphémère au redéploiement **fortement étayée** si un déploiement/redémarrage est avéré entre `appliedAt` et maintenant (dates §2), sinon circonstanciel |
| Préfixe sans `/` initial (écrit `postgres`) + `filestore_match = false` | **S3** — la ligne `FileStore` attendue n'existe pas | **Conclusif** (quel que soit le pilote actuel) |
| Préfixe sans `/` initial + `filestore_match = true` + pilote actuel `disk`/absent | **S1 inverse** — la ligne existe en base mais le lecteur disque ne la voit pas | **Conclusif** (format d'écriture + appariement + pilote actuel) |
| Préfixe `/…` + `filestore_match = true` + pilote actuel `postgres` | Incohérent avec un 400 persistant : `exists()` devrait trouver la ligne | À re-vérifier (pilote au moment de l'analyse, base connectée) — ne pas conclure |
| `filestore_match = true` + pilote cohérent avec le format d'écriture | Le 400 ne peut pas venir de `exists()` | Revoir l'hypothèse (autre 400, autre déploiement que celui relevé) |

Q2/Q3 seuls restent **circonstanciels** (vue d'ensemble de population) ;
Q4 est la requête discriminante : format d'écriture + appariement exact +
pilote actuel suffisent à classer S1/S2/S3 dans la plupart des combinaisons.
Q5 mesure seulement l'ampleur (combien de candidatures partagent le motif),
jamais la cause d'un cas.

## 5. Stratégie de récupération la plus sûre (recommandation — rien n'est appliqué)

Ordre recommandé, chaque étape sous autorisation distincte :

1. **Décider sur preuves** (§2–§4 ci-dessus) — aucune écriture.
2. **F1 (configuration seulement)** : si le pilote effectif n'est pas
   `postgres`, le fixer explicitement à `postgres` sur le backend déployé et
   redéployer le backend seul. Effet : les futurs snapshots vivent en base.
   Limite assumée : les snapshots disque déjà perdus ne sont pas restaurés.
3. **Récupération des candidatures touchées** : les fichiers perdus sont
   irrécupérables côté serveur ; la voie honnête est le ré-upload du CV par
   le candidat. Deux sous-options, décision produit requise :
   - nouvelle candidature (bloquée par `@@unique([candidateId, jobId])` tant
     que l'ancienne ligne existe — implique une décision explicite sur la
     ligne existante, par exemple réutilisation via F3 ci-dessous) ;
   - **F3** : à l'analyse, si le snapshot est absent mais le fichier CV du
     candidat existe encore, recréer le snapshot depuis ce fichier (comporte
     un changement de la sémantique « snapshot immuable » — code + tests,
     autorisation dédiée).
4. **F2 (code, phase distincte)** : unifier l'upload profil sur l'abstraction
   `storage` (supprimer les `fs` directs de `candidates.ts` et la relecture
   `fs` d'`applications.ts`), avec tests — supprime la classe de défaut à la
   racine pour l'avenir, y compris les uploads.
5. **Test `/analyze` contrôlé** seulement après 1–3 et autorisation distincte
   (`docs/ANALYZE_TEST_PLAN.md`), jamais avant.

Dans tous les cas : **aucune migration** n'est requise par F1/F3/F2 (le schéma
contient déjà `FileStore`), et le déploiement du code H1/H2 reste une décision
séparée (risque d'auto-déploiement documenté au plan H2.3 §7).

**STOP — pack prêt ; exécution des relevés par l'opérateur, puis retour des
seuls résultats non secrets listés au §3. Aucun correctif appliqué.**
