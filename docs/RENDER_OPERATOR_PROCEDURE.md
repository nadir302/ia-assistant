# Procédure opérateur Render — vérification Backend ↔ AI (lecture seule)

| Champ | Valeur |
|---|---|
| Objet | Permettre à l'opérateur de vérifier, **sans aucun changement**, le commit déployé, la présence des variables, l'égalité des clés internes et `STORAGE_DRIVER` sur Render |
| Date de préparation | 2026-12-14 |
| Référence | `f6cb5ad` (diagnostic H1.0-F, `docs/INTEGRATION_DIAGNOSTIC_REPORT.md`) |
| Actions dans cette procédure | **Lecture seule uniquement** |
| Interdit pendant la procédure | Modifier une variable, déclencher un redéploiement, appeler `/analyze`, déployer du code, partager un secret (valeur, capture d'écran, empreinte) |
| Restitution attendue | Le formulaire du §8 uniquement : commits, dates, noms présents/absents, `MATCH`/`MISMATCH`, valeur de `STORAGE_DRIVER`, hôte de `AI_SERVICE_URL` |

> Contexte figé (diagnostic du 2026-12-14) : clés **locales** en MISMATCH
> mesuré ; clé locale backend rejetée par l'AI déployé (HTTP 500 en H1.0-F) ;
> AI déployé présumé `342e6cf` ≡ code `main` pré-H1 ; commit backend déployé
> inconnu ; `STORAGE_DRIVER` de production inconnu (défaut code : `disk`).

---

## 0. Règles de sécurité (à lire avant de commencer)

1. **Ne jamais** copier une valeur de secret dans un chat, un ticket, un
   e-mail, une capture d'écran ou un fichier partagé. Les valeurs ne quittent
   pas le Dashboard Render et l'œil de l'opérateur.
2. Ne pas ouvrir une session de terminal avec une valeur de secret en argument
   (historique shell). La comparaison du §4 est **visuelle** ; le renforcement
   par empreinte (§4.2) est optionnel et reste local.
3. Si une valeur est accidentellement exposée : la considérer comme compromise
   et procéder à une rotation (§6, M1) avant toute autre chose.
4. Cette procédure ne modifie rien : aucun bouton de sauvegarde/déploiement
   ne doit être utilisé. En cas de doute sur un libellé (« Save », « Deploy »),
   s'arrêter et noter la question dans le formulaire.

Durée estimée : ~15 minutes. Matériel : accès au compte Render opérateur,
deux onglets (un par service).

## 1. Étape A — Backend : commit et date de déploiement

Service : **`ia-assistant-1`** (backend, `https://ia-assistant-1-6gut.onrender.com`).

1. Dashboard Render → ouvrir le service backend.
2. Onglet **Deploys** : identifier le déploiement marqué actif/live ; relever
   le **commit affiché** (SHA court ou complet) et la **date/heure**.
3. Si un lien « View commit » ou la branche source est affiché, relever aussi
   la branche (attendu présumé : `main`).
4. (Optionnel, lecture seule) **Settings** : noter la source configurée
   (repo/branche, build command) **sans rien modifier**.

Résultat attendu si le déploiement suit `main` : commit `94f689d` (ou un
descendant de `main` postérieur — à constater, pas à présumer).
À consigner au §8 : `backend_commit`, `backend_deploy_date`, `backend_branch`.

## 2. Étape B — Service AI : commit et date de déploiement

Service : **`ia-assistant-2`** (`https://ia-assistant-2.onrender.com`), même méthode qu'en §1.

Résultat attendu d'après la lecture Dashboard faite en H1.0-B :
commit **`342e6cf`**, dont le code `ai-service/` est **identique à `main`**
(vérifié par git : diff vide) — donc pré-H1. Toute divergence relevée est
consignée telle quelle.
À consigner : `ai_commit`, `ai_deploy_date`, `ai_branch`.

## 3. Étape C — Présence des variables (noms uniquement)

Pour chaque service : onglet **Environment**. Relever **présent/absent** pour
chaque nom (ne pas recopier les valeurs) ; si le Dashboard affiche une date de
dernière modification par variable, la relever aussi.

Backend (`ia-assistant-1`) :

| Variable | À relever |
|---|---|
| `INTERNAL_API_KEY` | présent / absent |
| `AI_SERVICE_URL` | présent / absent + **hôte uniquement** (ex. `ia-assistant-2.onrender.com`) |
| `NODE_ENV` | présent / absent (valeur lisible : `production` attendu) |
| `STORAGE_DRIVER` | **valeur complète** (ce n'est pas un secret) ou absent |
| `AI_SERVICE_TIMEOUT_MS` | présent / absent (optionnel) |

Service AI (`ia-assistant-2`) :

| Variable | À relever |
|---|---|
| `INTERNAL_API_KEY` | présent / absent |
| `FLASK_ENV` | présent / absent (optionnel) |

Question d'ordonnancement à trancher à partir des dates relevées :
**un déploiement a-t-il eu lieu après la dernière modification de
`INTERNAL_API_KEY` sur chaque service ?** (Sans redéploiement, un processus
peut continuer avec l'ancienne valeur selon le type de service.)

## 4. Étape D — Comparaison des clés (MATCH / MISMATCH uniquement)

### 4.1 Méthode principale : visuelle, dans le Dashboard

1. Ouvrir l'onglet Environment des **deux** services (deux onglets).
2. Révéler chaque valeur `INTERNAL_API_KEY` uniquement dans le Dashboard
   (bouton œil/« reveal » propre à Render, si présent).
3. Comparer **caractère par caractère**, sans copier-coller les valeurs hors
   du navigateur (le presse-papiers/historique sont des copies).
4. Consigner uniquement : `internal_keys_match: MATCH | MISMATCH`.
   En cas de doute sur un caractère, recommencer calmement plutôt que de
   copier la valeur dans un outil tiers.

### 4.2 Renforcement optionnel (empreintes, toujours local)

Si la comparaison visuelle laisse un doute : calculer, **sur la machine de
l'opérateur uniquement**, l'empreinte SHA-256 de chaque valeur (saisie
interactively, jamais en argument de ligne de commande), comparer les deux
empreintes, puis les effacer. Ne transmettre ni les valeurs ni les empreintes —
uniquement `MATCH`/`MISMATCH`.

### 4.3 Comparaison complémentaire (explique H1.0-F, optionnelle)

Si l'opérateur souhaite boucler le diagnostic : comparer aussi la clé AI
déployé à la clé du `backend/.env` **local** (même méthode visuelle/empreinte
locale). Résultat attendu au vu de H1.0-F : `MISMATCH` (le backend local a été
rejeté par l'AI déployé). Consigner séparément :
`local_backend_vs_deployed_ai: MATCH | MISMATCH`.

## 5. Étape E — `STORAGE_DRIVER` effectif et configuration associée

Relever la valeur exacte côté backend (§3). Interprétation par le code actuel
(`backend/src/lib/storage.ts:74-80`) :

| Valeur relevée | Pilote effectif | Conséquences |
|---|---|---|
| absent, vide, ou toute autre valeur | **`disk`** (`LocalFileStorage`, défaut du code) | Fichiers sur le disque du service — **éphémère sur Render gratuit** : perte possible des fichiers au redéploiement/redémarrage. Les endpoints qui passent par l'abstraction `storage` écrivent dans `uploads/` ; ceux en `fs` direct (upload CV candidat : `candidates.ts` `fs.writeFileSync` ; relecture du CV candidat : `applications.ts` `fs.readFileSync`) restent sur disque **quel que soit le pilote** |
| `postgres` | **`PostgresFileStorage`** (table `FileStore`, octets en base) | Les écritures via l'abstraction `storage` persistent en base ; les endpoints `fs` directs restent sur disque éphémère — l'incohérence préexistante (P0-5) demeure et doit être traitée séparément |
| `disk` explicite | `disk` | identique au défaut, explicite |

Noter aussi si des CV déjà uploadés existent en production avant toute
éventuelle bascule (toute bascule ultérieure orphelinerait les fichiers
existants du pilote précédent pour les chemins concernés — voir §6, M2).

## 6. Modifications proposées SI nécessaire (présentées séparément — aucune à exécuter dans cette procédure)

| # | Modification proposée (si le besoin est établi par les §1–§5) | Conséquences / attention |
|---|---|---|
| M1 | **Alignement des clés** : générer une nouvelle valeur aléatoire forte et la poser à l'identique sur les deux services, puis redéployer **les deux** services | Rétablit l'authentification inter-services (branche 200/422 au lieu de 401→500) ; invalide toute autre copie de l'ancienne clé ; fenêtre de coupure pendant les redéploiements ; n'exige **aucun** déploiement de code H1.x |
| M2 | **Fixer `STORAGE_DRIVER=postgres`** (si absent/`disk` en production) + redéploiement backend | Persistance base pour les écritures via `storage` ; **ne migre pas** les fichiers disque existants (risque d'orphelins à traiter/inspecter avant bascule) ; les endpoints `fs` directs restent sur disque (P0-5 inchangé) |
| M3 | **Déployer le code H1.x** (push/merge vers `main` puis déploiement Render des deux services) | Amène qualité documentaire (H1.2), matching fiabilisé (H1.4), injections (H1.5), extraction (H1.3) en production ; compatibilité ascendante vérifiée en local (champs additifs, `analysis_version` inchangé) ; **décision totalement distincte** de M1/M2 |
| M4 | **Test contrôlé `/analyze`** (protocole H1.0-F : données synthétiques, base de test, nettoyage complet) | Seule façon d'établir en runtime les branches 200/422 et la persistance ; à n'autoriser qu'après M1-M3 éventuels et relevés §8 complets |

## 7. Résultats attendus et arbre de décision

| Relevé | Attendu si sain | Lecture si différent |
|---|---|---|
| Backend commit/date | descendant ou égal `94f689d` sur `main`, date connue | tout autre commit/branche = fait à consigner, pas une faute en soi |
| AI commit/date | `342e6cf` (H1.0-B) confirmé | divergence = mettre à jour la référence déployée |
| `AI_SERVICE_URL` (backend) | présent, hôte `ia-assistant-2.onrender.com` | hôte différent/localhost = cause suffisante de panne à corriger via M1-bis (autorisation distincte) |
| Clés déployées | `MATCH` | `MISMATCH` ou absence d'un côté = M1 nécessaire |
| `STORAGE_DRIVER` | `postgres` explicite (recommandé) | absent/`disk` = risque disque éphémère documenté, M2 à décider |
| Ordre déploiements vs changements de variables | chaque changement de variable suivi d'un déploiement | changement sans déploiement = processus sur ancienne valeur possible |

## 8. Formulaire de restitution (à retourner rempli, sans aucun secret)

```text
backend_commit:            (SHA court ou long, tel qu'affiché)
backend_deploy_date:       (date/heure affichées)
backend_branch:            (si affichée)
ai_commit:                 (SHA tel qu'affiché)
ai_deploy_date:            (date/heure affichées)
ai_branch:                 (si affichée)
backend_INTERNAL_API_KEY_present: oui/non
ai_INTERNAL_API_KEY_present:      oui/non
internal_keys_match:       MATCH | MISMATCH
local_backend_vs_deployed_ai:     MATCH | MISMATCH | non_fait
backend_AI_SERVICE_URL_host:      (hôte uniquement)
backend_NODE_ENV_present:         oui/non (valeur si lisible)
backend_STORAGE_DRIVER:           postgres | disk | absent | autre: ___
env_change_followed_by_deploy:    oui/non/incertain (par service si possible)
notes:                            (écarts constatés, libellés ambigus — aucune valeur secrète)
```

## 9. Décisions nécessitant une autorisation distincte

1. Toute modification de variable d'environnement sur Render (notamment M1/M2).
2. Tout déclenchement de redéploiement (manuel ou par push).
3. Toute rotation/remplacement de `INTERNAL_API_KEY`.
4. Tout push, merge ou déploiement de code H1.x (`main` ou branche).
5. Tout appel `POST /analyze` de test (protocole H1.0-F).
6. L'exécution du protocole de validation sur CV réels anonymisés.
7. Le démarrage de H2 (modification de formule/poids/seuils de scoring).
8. Toute modification du code métier, du schéma Prisma ou du frontend associée.

**STOP après préparation de cette procédure — aucune modification n'a été
effectuée, aucun redéploiement déclenché, aucun `/analyze` lancé.**
