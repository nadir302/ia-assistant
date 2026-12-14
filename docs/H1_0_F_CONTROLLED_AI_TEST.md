# H1.0-F — Controlled Backend → AI Test

| Champ | Valeur |
|---|---|
| Phase | **H1.0-F — test contrôlé Backend → AI** |
| Date d'exécution | 2026-12-14, 06:00:42 → 06:00:57 UTC |
| Run ID | `h1f_1797228042948` |
| Backend testé | Backend **local** (`src/index.ts`, port 4010, `NODE_ENV=development`) |
| Base utilisée | `DATABASE_URL_TEST`, hôte **local** uniquement |
| Service AI ciblé | `https://ia-assistant-2.onrender.com` (Live) |
| Appels `/analyze` | **1**, sur données synthétiques |
| Comptes / CV / candidatures de production | **aucun** |
| Données réelles utilisées | **aucune** |
| Migration exécutée | **aucune** |
| Modification de code métier | **aucune** |
| Valeur de secret lue ou affichée | **aucune** |
| Preuve machine | `%TEMP%\opencode\h1_0_f\result.json` |

> Classification : **VERIFIED** (exécuté), **HTTP-VERIFIED** (réponse observée), **CODE-VERIFIED** (lu dans le code), **INFERRED** (déduction non directement observable), **UNVERIFIED**.

---

## 1. Objectif

Établir si un Backend HireFlow peut joindre, authentifier et exploiter le service AI Live, sans compte ni donnée de production, en un seul appel contrôlé.

---

## 2. Préconditions et gardes

| Garde | Résultat | Classification |
|---|---|---|
| `DATABASE_URL_TEST` présent et hôte local | PASS | VERIFIED |
| `DATABASE_URL_TEST` accepte les connexions TCP | `connected` en 49 ms | VERIFIED |
| `prisma migrate status` sur la base de test | exit 0, schéma à jour, aucune migration en attente | VERIFIED |
| `AI_SERVICE_URL` strictement égal à l'URL attendue | PASS | VERIFIED |
| `INTERNAL_API_KEY` présent et longueur ≥ 16 | PASS (valeur jamais affichée) | VERIFIED |
| `STORAGE_DRIVER` effectif en local | non défini → stockage disque (`fs`) | VERIFIED (local uniquement) |

Aucune migration n'a été nécessaire ni exécutée.

---

## 3. Déroulement réel

| Étape | Résultat | Durée |
|---|---|---|
| Pré chauffe AI Live (`GET /health`) | HTTP 200 au **1er essai** | 577 ms |
| Démarrage du backend local | 3 échecs de connexion puis HTTP 200 | prêt en **9,1 s** |
| Création des identités synthétiques (base de test) | OK | — |
| Connexion candidat + recruteur (cookies réels) | OK | — |
| Création et publication d'une offre | OK | — |
| Upload d'un CV PDF synthétique | OK | — |
| Création de la candidature | OK | — |
| **`POST /api/applications/:id/analyze`** | **HTTP 500**, code `AI_SERVICE_ERROR` | **480 ms** |
| Ligne `AIAnalysis` en base | **absente** | — |
| Nettoyage | 0 utilisateur restant, 0 candidature restante, **2 fichiers supprimés** | — |
| Arrêt du backend local | OK, port 4010 libéré | — |

Le préchauffage AI a été immédiat (577 ms), ce qui montre que le service était déjà chaud au moment du test.

---

## 4. Résultat technique

```text
HTTP 500
error.code    = AI_SERVICE_ERROR
error.message = AI analysis is temporarily unavailable.
durée         = 480 ms
persistance   = aucune ligne AIAnalysis
```

Lecture par le code Backend (`callAiService`, **CODE-VERIFIED**) :

| Réponse amont | Transformation Backend |
|---|---|
| `422` | transmis tel quel |
| `401` | **`500 AI_SERVICE_ERROR`** |
| autre non-2xx | `502 AI_SERVICE_ERROR` |
| `200` invalide | `502 AI_INVALID_RESPONSE` |
| timeout | `504` |
| connexion impossible | `503` après une nouvelle tentative |

Le `500 AI_SERVICE_ERROR` en 480 ms correspond donc, par **INFÉRENCE**, à un `401` renvoyé par Flask. Le Backend ne relaie jamais le statut amont : ce n'est pas une observation directe.

---

## 5. Causes possibles, non départageables de l'extérieur

1. **La clé locale diffère de la clé déployée de l'AI.** La clé a été régénérée et appliquée côté Render ; `backend/.env` n'a pas été modifié depuis le **12/12/2026 22:22:34**, soit **avant** ce test. Ce scénario est le plus probable.
2. **L'AI déployée n'a pas de clé attendue configurée.** Flask retourne alors `401` pour toute clé fournie. Indistinguable du cas 1 par un appel externe.
3. Un rejet `401` d'une autre origine est improbable : `/health` répond 200 et la réponse arrive en 480 ms.

Un second essai sans modification de la clé locale aurait produit le même résultat : il n'a pas été exécuté.

---

## 6. Ce qui est désormais établi

| Élément | Niveau |
|---|---|
| Le Backend atteint bien `https://ia-assistant-2.onrender.com` | **HTTP-VERIFIED** |
| La route `/analyze` de l'AI répond rapidement une fois chaude | **HTTP-VERIFIED** (480 ms) |
| Le mapping d'erreur Backend est conforme au code | **CODE-VERIFIED** |
| Le schéma d'erreur ne fuit aucun secret | **VERIFIED** |
| Le nettoyage est complet (base et fichiers) | **VERIFIED** |
| Aucune donnée réelle n'a été touchée | **VERIFIED** |
| L'authentification interne Backend → AI fonctionne | **NON ÉTABLI** — échec |
| Égalité effective des clés | **UNVERIFIED**, avec un indice défavorable pour la clé locale |
| Runtime du Backend Render `ia-assistant-1` | **UNVERIFIED** — test local uniquement |

---

## 7. Limites du test

- Le backend testé est **local**, pas le processus Render : le résultat ne prouve rien sur la configuration chargée par `ia-assistant-1`.
- `NODE_ENV=development`, donc la validation stricte de production n'était pas active.
- Le statut amont de l'AI n'est pas observable : seule la transformation Backend est visible.
- Un seul appel réseau protégé a été effectué, conformément au plan.

---

## 8. État

```text
BLOCKED
```

Motif : l'AI déployée rejette l'authentification interne présentée par le Backend (ou n'a pas de clé attendue). Le lien Backend → AI n'est donc pas fonctionnel, et aucun autre test ne peut être concluant tant que ce point n'est pas corrigé.

---

## 9. Prochaines actions, sous autorisation

1. Vérifier dans Render que `ia-assistant-2` possède bien une `INTERNAL_API_KEY` définie.
2. Aligner la valeur locale de `backend/.env` sur celle de l'AI déployée, sans jamais communiquer la valeur.
3. Autoriser **une seule** réexécution du même script.
4. Si `200` : le lien sera établi pour un backend local ; il restera à confirmer sur le backend Render lors d'une phase dédiée.
5. Si `500` de nouveau : la cause sera à chercher côté AI déployée (clé absente ou non chargée par Gunicorn), et non dans le code Backend.

Aucun document autre que celui-ci n'a été créé pour cette phase. Aucun fichier métier, configuration, service, migration ou donnée de production n'a été modifié.
