# Deployment runbook — HireFlow (migration, déploiement, retour arrière)

> Révision 2026-12-15 (décision opérateur n°2). **Aucun déploiement ni
> aucune migration n'est autorisé par ce document.** Priorité rappelée :
> la production souffre déjà de `CV_SNAPSHOT_MISSING` / `CV_FILE_MISSING` ;
> le correctif est le code de stockage unifié F2 (déjà committé `8baef62`,
> **non déployé**). La migration ci-dessous est un prérequis du nouveau
> backend, pas le correctif lui-même : seul le déploiement du backend
> corrige les incidents. État vérifié le plus récent : `/health` live 200×2
> (backend après cold start > 90 s) ; tentative `/analyze` n°3 = HTTP 500
> (clé locale désalignée, `docs/ANALYZE_ATTEMPT_3.md`).

## 1. (a) Migration `20261214130000_h2_calibration_history` — SQL exact et changements

Fichier : `backend/prisma/migrations/20261214130000_h2_calibration_history/migration.sql`
(écrite à la main, **jamais appliquée en production** ; appliquée uniquement
sur bases locales de test/jetables).

```sql
ALTER TABLE "Job" ADD COLUMN     "scoringWeights" JSONB,
ADD COLUMN     "mandatorySkills" TEXT[] NOT NULL DEFAULT '{}',
ADD COLUMN     "calibrationTemplate" TEXT NOT NULL DEFAULT 'default';

DROP INDEX "AIAnalysis_applicationId_key";
ALTER TABLE "AIAnalysis" ADD COLUMN     "scoringVersion" TEXT NOT NULL DEFAULT '1.0',
ADD COLUMN     "scoringConfig" JSONB;

CREATE INDEX "AIAnalysis_applicationId_createdAt_idx" ON "AIAnalysis"("applicationId", "createdAt");

CREATE TABLE "InterviewFeedback" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "recruiterId" TEXT NOT NULL,
    "focusArea" TEXT,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InterviewFeedback_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InterviewFeedback_applicationId_idx" ON "InterviewFeedback"("applicationId");

ALTER TABLE "InterviewFeedback" ADD CONSTRAINT "InterviewFeedback_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InterviewFeedback" ADD CONSTRAINT "InterviewFeedback_recruiterId_fkey" FOREIGN KEY ("recruiterId") REFERENCES "RecruiterProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

Inventaire exhaustif des changements :

| # | Objet | Changement | Données existantes |
|---|---|---|---|
| 1 | `Job.scoringWeights` | colonne JSONB nullable ajoutée | NULL pour l'existant (= défauts historiques) |
| 2 | `Job.mandatorySkills` | colonne TEXT[] NOT NULL DEFAULT `'{}'` | tableau vide pour l'existant |
| 3 | `Job.calibrationTemplate` | colonne TEXT NOT NULL DEFAULT `'default'` | `'default'` pour l'existant |
| 4 | Index `AIAnalysis_applicationId_key` | **supprimé** (voir §2) | aucune ligne touchée |
| 5 | `AIAnalysis.scoringVersion` | colonne TEXT NOT NULL DEFAULT `'1.0'` | `'1.0'` pour l'existant |
| 6 | `AIAnalysis.scoringConfig` | colonne JSONB nullable | NULL pour l'existant |
| 7 | Index `AIAnalysis_applicationId_createdAt_idx` | créé (applicationId, createdAt) | remplit l'historique existant |
| 8 | Table `InterviewFeedback` | créée (PK id) + index applicationId + 2 FK CASCADE | table vide au départ |

Aucune colonne supprimée, aucun type modifié, aucune ligne supprimée ou
réécrite. L'index existant `AIAnalysis_applicationId_idx` est conservé.

**Preuve de répétition locale (2026-12-15)** : base locale jetable créée,
`prisma migrate deploy` complet depuis base vide = **10,51 s** (7 migrations
incluses), puis base supprimée. Sur une production déjà migrée jusqu'à
`20261214130000` exclus, le seul pas incrémental est le DDL ci-dessus
(quelques secondes attendues ; les `ADD COLUMN ... DEFAULT` sur tables
existantes sont des métadonnées en PostgreSQL, pas des réécritures).

## 2. (b) Contrainte unique `AIAnalysis.applicationId`

**Oui, elle est supprimée** : `DROP INDEX "AIAnalysis_applicationId_key";`
est la seule partie non additive de la migration. Conséquence : plusieurs
lignes `AIAnalysis` par candidature deviennent possibles (historique
versionné). La contrainte référentielle (FK vers `Application`) est inchangée.

## 3. (c) La 5ᵉ combinaison : ancien backend + schéma migré — **cassante**

Le backend actuellement déployé (code de la branche `main`, vérifié par
`git show`) persiste les analyses par :

```ts
prisma.aIAnalysis.upsert({ where: { applicationId: appRow.id }, /* create + update */ })
```

Prisma génère pour un `upsert` un `INSERT ... ON CONFLICT ("applicationId")
DO UPDATE`. **Après** la migration, l'index unique visé par ce `ON CONFLICT`
n'existe plus : PostgreSQL répondra à chaque `/analyze` par
« there is no unique or exclusion constraint matching the ON CONFLICT
specification » → **HTTP 500 systématique sur l'analyse**, jusqu'au
déploiement du nouveau backend. Les lectures (`findUnique` + relation
singulière) restent fonctionnelles, mais l'écriture casse.

Règle absolue : **ne jamais laisser le schéma migré tourner sous l'ancien
backend** — ni migration seule appliquée « en avance », ni rollback du
backend seul après la migration (§6).

## 4. (d) Plan « expand puis contract » (recommandé)

Le fichier de migration actuel combine expand + contract en un pas. Pour un
déploiement sans fenêtre d'arrêt de l'analyse, le découpage sûr est :

| Étape | Contenu | Compatibilité |
|---|---|---|
| **M1 — Expand** | Colonnes Job (3) + colonnes AIAnalysis (2) + index composite + table `InterviewFeedback` (PK, index, 2 FK). **L'index unique est conservé.** | Ancien backend : colonnes ignorées, `upsert` inchangé ✅. Nouveau backend **double-mode requis** : `create`, et sur conflit unique (P2002) basculer en `update` — **ce comportement n'existe pas encore dans le code committé** (le nouveau backend fait un `create` simple qui échouerait sur une 2ᵉ analyse tant que l'unique est présent) : prérequis code avant cette voie |
| **M2 — Contract** | `DROP INDEX "AIAnalysis_applicationId_key"` uniquement | Après M2, le double-mode crée librement l'historique (le chemin update devient mort mais inoffensif). L'ancien backend devient **incompatible** à partir d'ici (§3) |

Alternative simple (fenêtre acceptée) : appliquer la migration actuelle en
un pas **pendant** la fenêtre, backend arrêté ou en redéploiement, puis
démarrer le nouveau backend (son `npm start` exécute `migrate deploy` de
toute façon) et le nouvel AI. Plus courte (secondes de DDL), mais aucun
service d'analyse pendant le basculement.

Dans les deux voies : le service AI peut être déployé à tout moment (les
deux backends acceptent ses réponses ; voir le tableau de compatibilité du
revue précédente — l'ancien backend ignore les champs nouveaux par strip
zod, le nouveau les accepte en optionnel).

## 5. (e) Répétition sur branche Neon — règles de sécurité données

Une branche Neon créée depuis la production **contient des données réelles
de candidats**. La répétition doit donc être **structurelle uniquement** :

- Autorisé : `prisma migrate deploy` (DDL seul), `prisma migrate status`,
  et des requêtes de **comptages/agrégats** et de **structure**
  (`information_schema`, `pg_indexes`, `COUNT(*)`).
- Interdit pour l'agent comme pour la procédure : lire, exporter ou copier
  des lignes personnelles (noms, emails, contenus de CV, JSON `analysis`).
  Les seules sorties admises sont des nombres et des noms d'objets de schéma.
- Exemples de contrôles sûrs (opérateur ou session autorisée, résultats =
  nombres uniquement) :

```sql
-- Comptages par préfixe de chemin (aucun contenu)
SELECT CASE WHEN "cvSnapshot" LIKE '/%' THEN 'disk' ELSE 'pg-key' END AS kind, COUNT(*) FROM "Application" GROUP BY 1;
SELECT CASE WHEN "filePath" LIKE '/%' THEN 'disk' ELSE 'pg-key' END AS kind, COUNT(*) FROM "CV" GROUP BY 1;
-- Structure après migration (noms d'index/colonnes uniquement)
SELECT indexname FROM pg_indexes WHERE tablename IN ('AIAnalysis','Job','InterviewFeedback') ORDER BY 1;
SELECT column_name FROM information_schema.columns WHERE table_name = 'AIAnalysis' ORDER BY ordinal_position;
```

## 6. (f) Ordre final, vérifications, retour arrière, fenêtre

### Ordre recommandé (voie expand/contract)

0. **[OPÉRATEUR]** Relevés Dashboard (§7) + déclenchement d'un snapshot/
   point de restauration Neon vérifié (sinon, reporter).
1. **[AUTORISATION]** Répétition M1 sur branche Neon (structure/comptages
   uniquement, §5) + chronométrage.
2. **[AUTORISATION]** Appliquer M1 en production (fenêtre) — l'ancien
   backend continue de fonctionner.
3. **[AUTORISATION]** Déployer le backend double-mode (prérequis code §4),
   puis le service AI nouveau (ordre AI/backend interchangeable).
4. **Vérifications post-déploiement immédiat** : `/health` ×2 ; un
   `/analyze` synthétique contrôlé (compte de test opérateur, nettoyage) ;
   contrôle que `CV_SNAPSHOT_MISSING`/`CV_FILE_MISSING` ne réapparaissent
   plus sur les nouveaux uploads ; lecture de l'historique côté recruteur.
5. **[AUTORISATION, ≥ 1 cycle stable]** Appliquer M2 (drop de l'unicité) ;
   re-vérifier un 2ᵉ `/analyze` sur la même candidature (doit créer une
   2ᵉ ligne d'historique, sans écraser la première).

### Retour arrière

- **Avant M2** : redéployer l'ancien backend suffit (colonnes/table
  ajoutées inertes, unicité toujours présente pour son `upsert`).
- **Après M2** : retour à l'ancien backend **impossible en l'état** (son
  `upsert` exige l'index unique, §3). Procédure : (i) compter les
  applications avec >1 ligne `AIAnalysis` ; (ii) supprimer les doublons en
  ne gardant que la dernière ligne par candidature (décision opérateur,
  données d'analyse uniquement — jamais les candidatures ni les CV) ;
  (iii) recréer l'index unique ; (iv) redéployer l'ancien backend. C'est
  le point de non-retour facile : M2 se décide seulement après stabilité.
- **Service AI** : retour arrière libre à tout moment (compatible avec les
  deux backends).

### Fenêtre de déploiement

DDL mesuré localement : migration complète depuis base vide = 10,5 s ;
l'incrémental M1/M2 seul est de l'ordre de la seconde. Le temps dominant
est le redémarrage/cold-start des services (observé : backend > 90 s au
réveil à froid sur plan gratuit). **Fenêtre recommandée : 30–45 minutes en
creux de trafic** (ex. en soirée tardive, à confirmer selon vos journaux de
trafic — aucun trafic n'a été lu pour ce document), avec gel des
dépôts de CV critiques pendant le basculement backend. Hors fenêtre :
aucun pas ne doit être appliqué « en avance ».

## 7. (g) `STORAGE_DRIVER` en production et sort des CV déjà manquants

### Vérifier le pilote effectif (3 méthodes concrètes, sans lire de CV)

1. **Dashboard Render** (définitif) : valeur de `STORAGE_DRIVER` sur le
   service backend (nom + valeur, non secrète).
2. **Census par préfixe** (comptages SQL du §5) : les écritures disque
   commencent par `/`, les clés PostgreSQL (`cvs/…`, `snapshots/…`) n'ont
   pas de barre initiale. Le préfixe majoritaire des lignes récentes
   révèle le pilote historique ; un mélange révèle un changement de pilote
   passé.
3. **Test d'upload contrôlé** : avec un compte candidat de test opérateur,
   déposer un petit PDF synthétique puis vérifier (comptage SQL) le format
   du `filePath` créé.

### Sort des CV déjà manquants

- Les lignes `Application`/`CV` subsistent ; seules les **octets** peuvent
  être perdus (disque éphémère du plan gratuit, ou pilote discordant avant
  le correctif F2). **Irrécupérables côté serveur** si le fichier n'existe
  plus ni sur disque ni en `FileStore`.
- **Quels candidats, sans lire leurs CV** : requêtes de comptages du §5 +
  jointure de présence (structurelle, aucune lecture de contenu) :

```sql
-- Candidatures dont le snapshot n'existe pas dans FileStore (pilote postgres)
SELECT COUNT(*) FROM "Application" a
LEFT JOIN "FileStore" f ON f."key" = a."cvSnapshot"
WHERE f."key" IS NULL;
-- Liste opérationnelle pour l'opérateur uniquement (références, pas de contenu)
SELECT a."reference", a."appliedAt" FROM "Application" a
LEFT JOIN "FileStore" f ON f."key" = a."cvSnapshot"
WHERE f."key" IS NULL ORDER BY a."appliedAt";
```

- **Que faire** : (i) contacter les candidats concernés (références ci-dessus,
  côté opérateur) pour un nouveau dépôt de CV ; (ii) une candidature
  existante ne peut pas recevoir un nouveau snapshot par l'UI (le snapshot
  est figé à la soumission et l'unicité candidat+offre bloque un nouvel
  envoi) — la recréation d'une candidature est une **décision opérateur
  supervisée** (suppression/recréation de la ligne candidature uniquement,
  jamais des autres candidatures) ou l'acceptation d'analyses impossibles
  sur ces anciennes candidatures ; (iii) après déploiement du backend F2,
  tout nouveau dépôt/snapshot repasse par l'abstraction unifiée et le
  risque ne se reproduit plus, quel que soit le pilote.
- Ne jamais supprimer en masse les lignes `Application`/`CV` concernées
  sans revue opérateur ligne par ligne via les références ci-dessus.

**STOP — aucun déploiement ni migration sans accord explicite de l'opérateur.**
