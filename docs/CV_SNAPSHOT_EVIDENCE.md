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
  production ni s'y connecter. Les trois requêtes du §3 sont préparées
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
```

Restituer uniquement : `appliedAt`, `has_snapshot`, le comptage Q2, les
préfixes/comptages Q3. Aucune ligne de contenu de fichier n'est demandée.

## 4. Détermination du scénario selon les résultats

| Preuves relevées | Scénario retenu |
|---|---|
| `STORAGE_DRIVER` production = `postgres` aujourd'hui, Q3 montre des clés en chemins absolus disque (ex. préfixe contenant `uploads/cv-snapshots` avec un préfixe hôte long) ou Q2 faible, et déploiement intermédiaire entre `appliedAt` et aujourd'hui | **S1** — snapshot écrit en mode `disk`, relu en mode `postgres` (ou inverse selon le sens du changement) |
| `STORAGE_DRIVER` absent/`disk`, Q2 = 0 ou sans rapport avec les candidatures, `appliedAt` antérieure au dernier déploiement/redémarrage | **S2** — fichiers disque perdus sur le système éphémère (plan gratuit, aucun disque persistant au Blueprint ni à déclarer) |
| `STORAGE_DRIVER=postgres`, Q2 > 0, Q3 montre des clés `.../cv-snapshots/...` mais **pas** celle de la candidature (contrôle complémentaire : `select count(*) from "FileStore" where key = (select "cvSnapshot" from "Application" where id = '<APPLICATION_ID>')` = 0) | **S3** — ligne `FileStore` absente pour ce snapshot |
| `has_snapshot = false` (chaîne vide) | **S4** — snapshot jamais écrit/valeur vide (le schéma rend `null` impossible ; reste la chaîne vide) |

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
