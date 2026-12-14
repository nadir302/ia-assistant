# Clôture diagnostique H1.0-F — intégration Backend → AI (Render)

| Champ | Valeur |
|---|---|
| Étape | Diagnostic strict du blocage H1.0-F (vérification seule) |
| Date | 2026-12-14 |
| Référence | `395382d` (validation externe) sur `feature/ai-quality` |
| Appel `/analyze` | **Aucun** (interdit dans le périmètre) |
| Secrets affichés/copiés | **Aucun** (booléens et noms de variables seulement) |
| Modification Render/code | **Aucune** |

> Verdict clés internes : **UNVERIFIED pour les valeurs déployées** —
> avec **MISMATCH local mesuré** et **MISMATCH fonctionnel historique prouvé**
> (H1.0-F). Détail et actions opérateur §5. Aucune intervention Render n'a été
> faite ; si une intervention est requise, elle est listée §5 et requiert une
> autorisation distincte.

---

## 1. Backend déployé — commit et état

| Élément | Statut |
|---|---|
| Service Render | `ia-assistant-1` (`https://ia-assistant-1-6gut.onrender.com`) |
| Santé au 2026-12-14 (11:58 UTC) | **HTTP 200 en 27,5 s** (`/health` → `hireflow-api` `ok`) — HTTP-VERIFIED |
| Commit déployé | **UNVERIFIED** : aucun endpoint ne l'expose (`/health` renvoie un `version: "0.1.0"` statique lu dans le code) ; non fourni par l'opérateur à ce jour |
| Code présumé déployé | branche `main` @ `94f689d` (dernière base connue) ; les changements H1.2/H1.4 (zod additif) vivent sur `feature/ai-quality`, **non poussés** → absents du déployé présumé |
| Validation de démarrage | `validateAiConfigForStartup()` + `validateProductionEnv()` sont appelées au boot (`index.ts:52,57`) : en production, une clé absente/dev/<16 caractères **fait échouer le démarrage**. Le processus répondant en 200, il est **inféré** qu'un `INTERNAL_API_KEY` non trivial est chargé côté backend déployé *si* `NODE_ENV=production` — inférence, pas une mesure de la valeur |

## 2. Service AI déployé — commit et état

| Élément | Statut |
|---|---|
| Service Render | `ia-assistant-2` (`https://ia-assistant-2.onrender.com`) |
| Santé au 2026-12-14 (11:58 UTC) | **HTTP 200 en 21,0 s** (`{"service":"hireflow-ai","status":"ok"}`) — HTTP-VERIFIED |
| Commit déployé | `342e6cf` selon le Dashboard Render relevé en H1.0-B (**DASHBOARD-VERIFIED à l'époque, non re-vérifiable aujourd'hui sans accès Dashboard**) |
| Équivalence de code | **VERIFIED par git** : `git diff main 342e6cf -- ai-service` est **vide** — le code AI déployé est identique à `main` @ `94f689d`, donc **antérieur à H1** (H1.2 qualité, H1.4 matching, H1.5 injections, H1.3 extraction sont sur la branche non poussée) |

Conséquence : même avec des clés alignées, le service déployé ne contient
aucun des correctifs H1. Les déployer exigera un push/merge/déploiement —
**hors périmètre, autorisation distincte requise**.

## 3. Clés internes — MATCH / MISMATCH / UNVERIFIED

Méthode sûre appliquée (autorisée) : lecture des `.env` **locaux** en mémoire,
comparaison **booléenne uniquement** — aucune valeur, longueur ou empreinte
n'a été affichée, journalisée ou copiée.

| Comparaison | Résultat | Preuve |
|---|---|---|
| Clé locale backend vs clé locale AI (`backend/.env` vs `ai-service/.env`) | **MISMATCH** | comparaison booléenne en mémoire (présentes des deux côtés) |
| Clé locale backend → service AI déployé, via l'unique appel contrôlé H1.0-F (2026-12-14 06:00 UTC) | **MISMATCH fonctionnel** | HTTP 500 `AI_SERVICE_ERROR` en 480 ms = rejet 401 amont du service AI — HTTP-VERIFIED (historique, `docs/H1_0_F_CONTROLLED_AI_TEST.md`) |
| Clé déployée backend vs clé déployée AI (Render ↔ Render) | **UNVERIFIED** | aucun accès sûr aux environnements Render dans ce périmètre ; l'égalité ne peut pas être établie depuis l'extérieur sans appeler `/analyze` (interdit ici) |

Faits de cohérence annexes (noms uniquement) : `backend/.env` local contient
`INTERNAL_API_KEY`, `AI_SERVICE_URL` (hôte local : `ia-assistant-2.onrender.com`,
cible correcte), `AI_SERVICE_TIMEOUT_MS` — modifié le 2026-12-12 22:22, donc
**inchangé depuis le test H1.0-F** ; `ai-service/.env` local ne contient que
`INTERNAL_API_KEY` (modifié le 2026-12-05).

Hypothèses restantes pour le blocage (non départageables sans accès Dashboard) :
(a) la clé déployée AI diffère de la clé backend déployée ; (b) la clé déployée
AI est absente (le service rejette alors toute clé présentée) ; (c) les valeurs
ont été changées sans redéploiement (environnement non adopté par le processus).
La déclaration opérateur d'alignement par régénération reste
**OPERATOR-DECLARED**, non reproduite par l'agent.

## 4. `STORAGE_DRIVER` — valeur effective et preuve disponible

| Élément | Statut |
|---|---|
| Valeur de production effective | **UNVERIFIED** — aucun endpoint ne l'expose et le Dashboard n'est pas accessible dans ce périmètre |
| Défaut du code | `'disk'` si la variable est absente (`storage.ts:74-76`) → stockage fichiers local |
| Présence locale | absente de `backend/.env` (nom vérifié) → en local, le défaut `disk` s'applique |
| Risque associé (déjà documenté P0-5) | si la production est en `disk` sur le disque éphémère Render, les fichiers CV des endpoints en `fs` direct peuvent être perdus aux redéploiements ; si elle vaut `postgres`, le stockage base (FileStore) s'applique aux endpoints via `storage` |

**Preuve disponible aujourd'hui : aucune en runtime.** La valeur doit être lue
par l'opérateur dans le Dashboard (§5).

## 5. Authentification et transmission d'erreurs — mécanisme vs comportement vérifié

| Comportement | Mécanisme (CODE-VERIFIED à HEAD et sur `main`) | Runtime vérifié |
|---|---|---|
| Service AI : `POST /analyze` exige `X-Internal-Api-Key`, comparaison à temps constant ; clé attendue vide ou différente → **401** | `app.py:29-34` (`_require_internal_key`) — identique sur `main` puisque `ai-service/` est inchangé entre `342e6cf` et `main` | Historique H1.0-F uniquement (401 amont → 500) ; **non re-testable sans `/analyze`** |
| Backend : 422 transmis tel quel (code+message) ; 401 → **500 `AI_SERVICE_ERROR`** ; autre non-2xx → 502 ; 200 invalide → 502 `AI_INVALID_RESPONSE` ; timeout → 504 | `applications.ts` (`callAiService`) — mapping identique sur `main` (vérifié par `git show`) | Historique H1.0-F (branche 401→500 observée) ; branches 422/502 **non ré-exercées** |
| `/health` des deux services sans authentification | endpoints publics par construction | **HTTP-VERIFIED aujourd'hui** (§1–§2) — ne prouve ni la configuration chargée ni l'égalité des secrets |

Distinction maintenue : le **mécanisme** est certain (lu dans le code déployé
présumé ≡ `main`), le **comportement en conditions réelles** n'est établi que
pour la branche 401 (H1.0-F) et les `/health`.

## 6. Actions opérateur nécessaires (aucune faite à cette étape)

Dans l'ordre, sans jamais transmettre de valeur de secret à l'agent :

1. **Dashboard Render — backend `ia-assistant-1`** : relever (a) le commit
   déployé affiché, (b) la présence (noms) des variables `INTERNAL_API_KEY`,
   `AI_SERVICE_URL`, `STORAGE_DRIVER`, `NODE_ENV`, (c) les dates de dernier
   déploiement et de dernière modification des variables.
2. **Dashboard Render — AI `ia-assistant-2`** : mêmes relevés (commit affiché
   — confirmer ou infirmer `342e6cf`), présence de `INTERNAL_API_KEY`.
3. **Égalité des clés, dans l'environnement de l'opérateur uniquement** :
   comparer les deux valeurs `INTERNAL_API_KEY` entre elles (visuellement ou
   par empreintes SHA-256 calculées localement des deux côtés) ; ne rien
   communiquer d'autre que `MATCH`/`MISMATCH`. En cas de mismatch ou d'absence
   d'un côté : fixer une **même nouvelle valeur aléatoire forte des deux
   côtés**, puis **redéployer les deux services** (un changement de variable
   sans redéploiement peut ne pas être adopté selon le type de service).
4. **`STORAGE_DRIVER`** : lire la valeur effective ; si elle est absente ou
   vaut `disk` en production, décider explicitement (recommandation
   documentée : `postgres` pour un disque éphémère) puis redéployer.
5. **Ne pas déployer la branche H1 par la même occasion sans autorisation
   distincte** : le déploiement du code H1.x (push/merge) est une décision
   séparée ; l'alignement des clés seul ne l'implique pas.
6. **Ensuite seulement** : demander une autorisation distincte pour un unique
   nouvel appel contrôlé `/analyze` (même protocole que H1.0-F : données
   synthétiques, base de test, nettoyage complet) afin d'établir la branche
   200 (ou 422) en runtime.

## 7. Blocages restants et clôture du diagnostic

- **Bloquant principal** : égalité des clés déployées **UNVERIFIED** — le
  diagnostic ne peut pas la trancher sans accès Dashboard (action opérateur
  §6.1–6.3) ni sans `/analyze` (interdit dans ce périmètre). Le MISMATCH local
  mesuré et le MISMATCH fonctionnel H1.0-F rendent un défaut de configuration
  **très probable**, sans désigner le côté fautif.
- **Bloquant secondaire** : le service AI déployé est le code pré-H1 et le
  commit backend déployé est inconnu ; toute validation de bout en bout des
  correctifs H1 exige d'abord une décision de déploiement distincte.
- `STORAGE_DRIVER` effectif inconnu (défaut code : `disk`).

**STOP — aucun test `/analyze`, aucune validation sur CV réelles et aucun
démarrage de H2 sans autorisation explicite. Aucune intervention Render n'a
été effectuée ; les actions du §6 requièrent l'opérateur et, pour le
redéploiement et le test `/analyze`, des autorisations distinctes.**

---

## Addendum (2026-12-14, post-diagnostic) — restitution opérateur

L'opérateur a exécuté la procédure (`docs/RENDER_OPERATOR_PROCEDURE.md`) et
restitué uniquement le résultat de comparaison des clés déployées :

- **Clés déployées backend ↔ AI : `MATCH`** (comparaison masquée dans
  l'environnement privé de l'opérateur ; aucune valeur communiquée ;
  aucun changement Render ni redéploiement effectué à cette occasion).
  Statut : **OPERATOR-REPORTED** — non vérifiable par l'agent, méthode
  conforme à la procédure.
- Les fichiers `.env` locaux sont inchangés depuis le diagnostic
  (horodatages 12-12 et 05-12) : le `MATCH` ne concerne donc pas la paire
  locale, toujours en **MISMATCH** mesuré, et le rejet du backend local par
  l'AI déployé (H1.0-F) reste expliqué par une clé locale backend différente
  de la paire déployée.
- Conséquence : la chaîne **déployée** backend→AI est vraisemblablement
  fonctionnelle côté authentification ; le test contrôlé local (plan
  `docs/ANALYZE_TEST_PLAN.md`) reste conditionné à l'alignement local par
  l'opérateur et à une autorisation distincte. Les autres champs du
  formulaire (commits/dates déployés, `STORAGE_DRIVER`) n'ont pas été
  restitués à ce stade et demeurent **UNVERIFIED**.
