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

## 4. (d) Plan « expand puis contract » (alternative **écartée** le 2026-12-15 au profit de la fenêtre unique §8)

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

---

## 8. Voie retenue : fenêtre unique (décision opérateur 2026-12-15)

Le plan expand/contract du §4 est écarté. La voie retenue est une **fenêtre
unique planifiée** : sauvegarde Neon → déploiement manuel du service AI →
déploiement manuel du backend (sa commande de démarrage applique la
migration). AutoDeploy désactivé pendant toute l'opération. Rien de ce
chapitre n'est exécuté sans accord explicite distinct.

### (a) Auto-Deploy Render — vérification et désactivation temporaire

Les deux services vivent sur le **même dépôt**. À vérifier par l'opérateur
dans le Dashboard Render (onglets Settings des deux services) :

1. Source de chaque service : dépôt + **branche surveillée** (attendu
   typiquement `main` pour les deux). Si les deux lisent la même branche
   avec Auto-Deploy activé, **une fusion sur `main` les déclenche
   simultanément** — exactement ce qu'il faut éviter pendant la fenêtre.
2. État actuel d'Auto-Deploy pour `ia-assistant-1` (backend) et
   `ia-assistant-2` (AI) : le relever (valeur oui/non) avant tout push.

Procédure de neutralisation (opérateur, Dashboard) :

1. Sur **chaque** service : Settings → Auto-Deploy → **désactiver**
   (déploiements manuels uniquement), puis **redéployer manuellement**
   n'est pas nécessaire pour ce réglage seul.
2. Fusionner et pousser les branches (§13) : avec Auto-Deploy désactivé,
   le push ne déclenche **aucun** déploiement.
3. Déploiements manuels dans l'ordre : d'abord le service **AI**
   (Manual Deploy → Deploy latest commit), vérification `/health` AI ;
   ensuite le service **backend** (Manual Deploy) — sa commande de
   démarrage applique la migration (§9).
4. Après vérifications (§11), réactiver Auto-Deploy sur les deux services
   (ou le laisser désactivé durablement : décision opérateur tracée ici).

### (b) Comment la migration s'exécute en production

Le backend démarre par `npm start`, dont le script committé est :

```
prisma migrate deploy && node dist/index.js
```

Donc, au déploiement manuel du backend : le conteneur démarre →
`prisma migrate deploy` applique les migrations en attente (ici la seule
nouvelle : DDL du §1) → seulement ensuite le serveur Node écoute.
Entre la fin de la migration et le démarrage complet du nouveau backend,
il s'écoule le temps de démarrage du processus (secondes, plus le
cold-start éventuel de la plateforme) pendant lequel **aucun nouveau
backend ne sert** ; selon le moment du basculement de la plateforme, une
instance ancienne peut encore servir transitoirement — or après migration,
l'ancien backend casse sur `/analyze` (§3 : `upsert`/`ON CONFLICT` sans
index unique). C'est pourquoi la fenêtre est en creux de trafic et les
dépôts/analyses y sont gelés côté opérateur (annonce maintenance si besoin).
Alternative manuelle équivalente (opérateur, avant le déploiement backend) :
appliquer la migration par une session `prisma migrate deploy` avec
`DATABASE_URL` de production depuis un poste autorisé — même effet, même
interdiction de laisser l'ancien backend servir après coup.

### (c) Sauvegarde Neon juste avant migration

1. Console Neon → Branches → **New branch** depuis la branche de production,
   nom horodaté (ex. `pre-deploy-2026-12-15`), avant toute migration.
2. **Durée de rétention** : dépend du plan Neon du projet — **à vérifier
   dans la console** (Branches → réglages/expiration de la branche créée,
   et limite de rétention du plan) et à noter ici avec la date d'expiration
   relevée. Ne pas supposer de valeur.
3. La branche de sauvegarde contient une copie structure + données au
   moment du branchement ; elle sert de point de restauration (§12) tant
   qu'elle n'est pas expirée/supprimée.
4. Ne consulter sur cette branche que des **comptages/structures** (§14).

### (d) Vérifications avant / après

**Avant la fenêtre (tout doit être vrai, sinon reporter)** :

- [ ] `/health` backend et AI = 200 (cold start absorbé, pas un timeout confondu)
- [ ] Clés déployées backend↔AI : comparaison masquée opérateur = **MATCH**
- [ ] `STORAGE_DRIVER` effectif relevé (§7) et cohérent avec les préfixes observés
- [ ] Migration répétée sur branche Neon (§14) : structure conforme, durée mesurée
- [ ] Branche de sauvegarde Neon créée (§10)
- [ ] Auto-Deploy désactivé sur les deux services (§8)
- [ ] Image/commit à déployer identifié (hash du merge §13)
- [ ] Fenêtre creuse choisie et gel des dépôts annoncé

**Après déploiements (dans l'ordre)** :

- [ ] `/health` AI puis backend = 200
- [ ] Un `/analyze` synthétique contrôlé (compte de test opérateur,
      nettoyage immédiat) → 200, persistance vérifiée, puis un second
      `/analyze` sur la même candidature → **2 lignes d'historique**
      (non-écrasement) et réponse de dernière version correcte
- [ ] Upload d'un CV synthétique (compte candidat de test) + lecture/
      téléchargement du snapshot par le recruteur de test OK
- [ ] Un email de test Brevo reçu sur l'adresse contrôlée de l'opérateur
- [ ] Aucune nouvelle erreur `CV_SNAPSHOT_MISSING`/`CV_FILE_MISSING` dans
      les journaux après les tests ci-dessus
- [ ] Réactiver Auto-Deploy (décision §8) et lever le gel

### (e) Plan de retour arrière

| Moment | Retour possible | Procédure |
|---|---|---|
| Avant migration appliquée | Total | Annuler les déploiements manuels ; l'ancien backend/AI restent en place ; Auto-Deploy inchangé |
| Après migration, nouveau backend démarré | Code : oui (partiel) | Redéployer le **commit backend précédent ≥ `165f48c`** (même famille « create » que l'actuel) : compatible avec le schéma migré. Le backend `main` pré-V3 (upsert) est **incompatible** sans restauration de l'unicité |
| Service AI | Oui, à tout moment | Redéployer le commit AI précédent (compatible avec les deux backends) |
| Retour complet à l'ancien backend (`main`) | Seulement avec restauration | Compter les candidatures à >1 ligne `AIAnalysis` → dédupliquer en gardant la dernière ligne par candidature (décision opérateur) → recréer l'index unique → redéployer `main`. Les lignes d'historique supprimées à cette étape sont perdues |
| Catastrophe données | Restauration Neon | Restaurer la branche de sauvegarde (§10) / point-in-time, pointer `DATABASE_URL` dessus (opérateur), redéployer le code correspondant. Les écritures post-sauvegarde sont perdues |
| Irréversible sans restauration | `DROP INDEX` seul | Sans déduplication préalable, l'unicité ne peut pas être recréée ; les colonnes ajoutées et la table `InterviewFeedback` sont inertes pour l'ancien code et peuvent rester |

### (f) Stratégie de fusion Git (sans réécriture, sans push avant accord)

État vérifié le 2026-12-15 : `feature/ai-baseline` est un **ancêtre** de
`feature/ai-quality` (déjà inclus) ; `main` local = `origin/main` =
`94f689d` ; `feature/ai-quality` n'a **aucun upstream** et n'a jamais été
poussée ; 38 commits séparent `main..feature/ai-quality`.

Ordre de fusion (merge commits ordinaires, aucune réécriture) :

1. `git checkout main` → `git merge feature/ai-baseline` (2 commits docs :
   `e2e8a19`, `0402851`) → commit de merge local.
2. `git merge feature/ai-quality` (36 commits restants, liste ci-dessous)
   → commit(s) de merge locaux.
3. **Push uniquement sur accord explicite** — avec Auto-Deploy désactivé
   (§8), le push ne déploie rien ; les déploiements suivent le §8/§11.

Commits `main..feature/ai-quality` (38, du plus ancien au plus récent) :

```
e2e8a19 docs(h1.0): add baseline audit and H1.0 pre-phase reports
0402851 docs(h1.0): record controlled backend-to-AI test result
96d36da docs(h1.1): add evaluation harness, corpus and frozen baseline
63c2e4d feat(h1.2): add document quality assessment
0bc43df fix(h1.4): reliable skill evidence, negation and education proximity
d2c9a0e feat(h1.5): structured FR/EN injection detection and neutralization
c049be1 feat(h1.3): robust page extraction for tables, columns and repeated furniture
af73aac test(h1.6): extend evaluation corpus to 200 cases with bilingual validation
395382d docs(validation): controlled external validation report before H2
f6cb5ad docs(diagnostic): close H1.0-F integration diagnosis without secrets
d2e33ae docs(render): operator procedure to verify deployed state without secrets
aef0709 docs(h2): scoring analysis and calibration plan, no formula change
7d92af2 feat(h2.1a): additive score coverage reporting, no score change
5fd8bff fix(h2.1b): null required-skills component when unspecified (D1)
1f5b7b6 feat(h2.2): visible preferred bonus in breakdown, partial stays zero (D3/D4)
bed4bb0 docs(validation): private CV protocol, H2.3 plan and controlled analyze test plan
c9df1ea docs(validation): final local verification battery and remaining external blockers
4925332 docs(diagnostic): operator restitution MATCH on deployed keys (addendum)
0134ca9 test(h2.3-prep): private CV adapter ready, thresholds approved, awaiting deposit
9835ffe docs(diagnostic): CV_SNAPSHOT_MISSING storage coherence investigation
86445f6 docs(diagnostic): operator evidence pack to classify CV_SNAPSHOT_MISSING scenario
9a41e4c docs(diagnostic): exact snapshot-to-FileStore match query and conclusive-vs-circumstantial grading
6913ca8 docs(diagnostic): CV_FILE_MISSING submission-path storage incoherence
8baef62 feat(full): complete AI CV analysis features, storage unification, taxonomy expansion
93b2a50 test(full): verify full implementation, fix fragmented-fallback relevance, add feature tests
54305c2 docs(test): second controlled analyze attempt isolates stale local key
165f48c feat(v3): complete Master Prompt V3 implementation (…) - untested, migration not applied
d248b83 test(v3): re-freeze golden for additive V3 fields - scores identical …
6f18496 docs(v3): compliance matrix + testing/validation report …
e03299c docs(phases): controlled /analyze attempt #3 … + deployment runbook
40ff3dc docs(deploy): migration SQL exact inventory …
f1849db chore: untrack h1_0_f smoke script …
c921d56 fix(ai): strip protected mentions before analysis …
eea6330 docs(ai): report on latest AI modifications …
ac471f5 feat(eval): DOCX support in private-CV adapter …
16e8c00 docs(h2.3): first run on deposited private CV …
d8598a5 feat(eval): H2.3 annotation skeletons for 3 test jobs …
9195d71 fix(ai): protected-stripping recall set FR/EN/AR …
```

Fichiers qui seront déployés par la fusion (`git diff --name-only main...HEAD`, 127 fichiers) :

```
.github/workflows/ci.yml
ai-service/analyzer/extractor.py
ai-service/analyzer/matcher.py
ai-service/analyzer/quality.py
ai-service/analyzer/schemas.py
ai-service/app.py
ai-service/config.py
ai-service/data/skills.json
ai-service/scorer.py
ai-service/tests/test_document_quality.py
ai-service/tests/test_extraction_layouts.py
ai-service/tests/test_fairness_counterfactual.py
ai-service/tests/test_full_features.py
ai-service/tests/test_injection_resilience.py
ai-service/tests/test_master_prompt_v3.py
ai-service/tests/test_preferred_bonus.py
ai-service/tests/test_protected_stripping.py
ai-service/tests/test_protected_stripping_recall.py
ai-service/tests/test_score_coverage.py
ai-service/tests/test_skill_reliability.py
backend/prisma/migrations/20261214130000_h2_calibration_history/migration.sql
backend/prisma/schema.prisma
backend/src/lib/calibration.test.ts
backend/src/lib/calibration.ts
backend/src/lib/storage.ts
backend/src/routes/ai.integration.test.ts
backend/src/routes/analysis-history.test.ts
backend/src/routes/applications.ts
backend/src/routes/candidates.ts
backend/src/routes/jobs.ts
docs/AI_LAST_CHANGES_REPORT.md
docs/AI_PROJECT_STATE.md
docs/AI_SCORING.md
docs/ANALYZE_ATTEMPT_3.md
docs/ANALYZE_TEST_PLAN.md
docs/ANALYZE_TEST_RESULT.md
docs/CV_FILE_MISSING_DIAGNOSTIC.md
docs/CV_SNAPSHOT_DIAGNOSTIC.md
docs/CV_SNAPSHOT_EVIDENCE.md
docs/DATA_GOVERNANCE.md
docs/DEPLOYMENT_RUNBOOK.md
docs/EXTERNAL_VALIDATION_REPORT.md
docs/FINAL_VERIFICATION_REPORT.md
docs/FULL_IMPLEMENTATION_REPORT.md
docs/FULL_VERIFICATION_REPORT.md
docs/H1_0_B_RENDER_CONFIGURATION.md
docs/H1_0_C_BACKEND_AI_INTEGRATION_TEST.md
docs/H1_0_D_DATABASE_CONNECTIVITY_AUDIT.md
docs/H1_0_E_CONFIGURATION_AUDIT.md
docs/H1_0_F_CONTROLLED_AI_TEST.md
docs/H1_0_PRODUCTION_CONNECTIVITY_AUDIT.md
docs/H1_1_MEASUREMENT_HARNESS.md
docs/H1_2_DOCUMENT_QUALITY.md
docs/H1_3_EXTRACTION_LAYOUTS.md
docs/H1_4_SKILL_RELIABILITY.md
docs/H1_5_INJECTION_RESILIENCE.md
docs/H1_6_CORPUS_200.md
docs/H2_1A_COVERAGE_REPORTING.md
docs/H2_1B_ZERO_ZERO_SEMANTICS.md
docs/H2_2_PARTIAL_AND_BONUS.md
docs/H2_3_FIRST_RUN.md
docs/H2_3_PLAN.md
docs/H2_SCORING_PLAN.md
docs/H4_SEMANTIC_FEASIBILITY.md
docs/HIREFLOW_BASELINE.md
docs/INTEGRATION_DIAGNOSTIC_REPORT.md
docs/MASTER_PROMPT_V3_COMPLIANCE_MATRIX.md
docs/MASTER_PROMPT_V3_IMPLEMENTATION_REPORT.md
docs/MASTER_PROMPT_V3_TESTING_VALIDATION_REPORT.md
docs/PRIVATE_CV_PROTOCOL.md
docs/PRODUCTION_READINESS.md
docs/RENDER_OPERATOR_PROCEDURE.md
eval/.gitignore
eval/README.md
eval/annotation_templates/MANIFEST_TEMPLATE.md
eval/annotation_templates/README.md
eval/annotation_templates/cv_backend.annotation.json
eval/annotation_templates/cv_frontend.annotation.json
eval/annotation_templates/cv_maintenance.annotation.json
eval/baseline/full_impl_baseline.json
eval/baseline/h1_1_baseline.json
eval/baseline/h1_2_baseline.json
eval/baseline/h1_3_baseline.json
eval/baseline/h1_4_baseline.json
eval/baseline/h1_5_baseline.json
eval/baseline/h1_6_baseline.json
eval/baseline/h2_1a_baseline.json
eval/baseline/h2_1b_baseline.json
eval/baseline/h2_2_baseline.json
eval/baseline/v3_baseline.json
eval/conftest.py
eval/corpus/build_corpus.py
eval/corpus/corpus.json
eval/golden/eval_000.json … eval_019.json + eval/golden/manifest.json (21 fichiers)
eval/harness.py
eval/metrics.py
eval/private_adapter.py
eval/run_eval.py
eval/tests/test_corpus.py
eval/tests/test_determinism.py
eval/tests/test_harness.py
eval/tests/test_metrics.py
eval/tests/test_private_adapter.py
frontend/src/app/(app)/dashboard/applications/[id]/page.tsx
frontend/src/app/(app)/dashboard/applications/page.tsx
frontend/src/app/(app)/dashboard/profile/page.tsx
frontend/src/components/jobs/job-form.tsx
```

Hors périmètre déployé : `eval/private/*` et `eval/results/*` (ignorés),
`backend/scripts/h1_0_f_live_ai_smoke.ts` (non suivi localement).

### (g) Commandes exactes — répétition Neon (à exécuter par l'opérateur)

Répétition **structure et comptages uniquement** ; la branche Neon créée
depuis la production contient des données réelles : n'y lire **aucune**
ligne personnelle (ni noms, ni emails, ni contenus de CV, ni JSON
`analysis`). Sorties admises : nombres et noms d'objets.

1. **Console Neon → Branches → New branch** : parent = branche de production,
   nom `rehearsal-pre-deploy` (branche jetable, distincte de la sauvegarde §10).
2. Attendre l'état « Ready », ouvrir la branche → **SQL Editor**, exécuter
   le bloc AVANT (comptages/structure) :

```sql
SELECT COUNT(*) AS applications FROM "Application";
SELECT COUNT(*) AS analyses FROM "AIAnalysis";
SELECT indexname FROM pg_indexes WHERE tablename = 'AIAnalysis' ORDER BY 1;
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name IN ('Job','AIAnalysis') ORDER BY table_name, ordinal_position;
```

3. Appliquer la migration sur cette branche : soit **Deployments/Migrations**
   de la console si disponible pour la branche, soit depuis un poste
   autorisé avec l'URL de connexion de la branche dans `DATABASE_URL`
   (variable d'environnement de session uniquement, jamais committée) :

```bash
npx prisma migrate deploy
```

4. Exécuter le bloc APRÈS (structure/comptages uniquement) :

```sql
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name IN ('Job','AIAnalysis','InterviewFeedback') ORDER BY table_name, ordinal_position;
SELECT indexname FROM pg_indexes WHERE tablename IN ('AIAnalysis','InterviewFeedback') ORDER BY 1;
SELECT COUNT(*) AS interview_feedback_rows FROM "InterviewFeedback";
SELECT "scoringVersion", COUNT(*) FROM "AIAnalysis" GROUP BY 1;
SELECT CASE WHEN "cvSnapshot" LIKE '/%' THEN 'disk' ELSE 'pg-key' END AS kind, COUNT(*)
FROM "Application" GROUP BY 1;
```

5. Résultats attendus : colonnes `scoringWeights`/`mandatorySkills`/
   `calibrationTemplate` sur Job ; `scoringVersion`/`scoringConfig` sur
   AIAnalysis ; index `AIAnalysis_applicationId_createdAt_idx` présent et
   `AIAnalysis_applicationId_key` **absent** ; table `InterviewFeedback`
   présente avec 0 ligne importée ; `scoringVersion` = `'1.0'` pour les
   lignes préexistantes. Chronométrer l'étape 3 (notée pour la fenêtre §11).
6. **Supprimer la branche de répétition** après relevé des résultats
   (la branche de sauvegarde §10 est conservée séparément).
7. Ne jamais exécuter ces requêtes contre la branche de production pour
   lire des données : sur la production, seuls les comptages de
   structure/préfixes du §7 sont admis, par l'opérateur.
