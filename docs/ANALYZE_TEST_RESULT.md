# Test contrôlé `/analyze` — résultat du second essai (post-restitution MATCH)

| Champ | Valeur |
|---|---|
| Objet | Deuxième exécution du plan `docs/ANALYZE_TEST_PLAN.md` (script `backend/scripts/h1_0_f_live_ai_smoke.ts`, non suivi) |
| Date | 2026-12-14 |
| Prérequis levés | Restitution opérateur `MATCH` (clés déployées) reçue ; préchauffage 90 s appliqué |
| Prérequis **non** levé | Alignement de la clé du backend **local** (fichiers `.env` inchangés, paire locale toujours en MISMATCH mesuré en booléen) |
| Données | 100 % synthétiques, base de test locale (`DATABASE_URL_TEST` hôte local vérifié par le garde-fou du script), nettoyage complet |
| Secrets affichés | **Aucun** (présence/longueur ≥16 seulement) |

---

## 1. Déroulé mesuré

| Étape | Résultat |
|---|---|
| Gardes (DB test locale, hôte AI exact, clé présente ≥16) | PASS ×3 |
| Préchauffage AI live | READY en 22,0 s (1er hit 18,5 s — cold start — puis 520 ms) |
| Préchauffage backend local (code HEAD, stockage unifié) | READY en 6,0 s |
| Seed synthétique + logins recruteur/candidat | OK |
| Création + publication de l'offre | OK |
| **Upload CV synthétique** (nouveau chemin `storage.save`) | **OK** |
| **Création de candidature** (snapshot via l'abstraction) | **OK** |
| `POST /analyze` (unique appel) | **HTTP 500 `AI_SERVICE_ERROR` en 398 ms** |
| Persistance | aucune ligne `AIAnalysis` (conforme : pas de création sur échec) |
| Nettoyage | **CLEAN** (0 utilisateur résiduel, 0 candidature, 2 fichiers supprimés) |

## 2. Interprétation

- La signature est **identique à H1.0-F** (500 en ~0,4 s = rejet 401 du service
  AI déployé mappé en 500 côté backend). Le préchauffage élimine l'explication
  « cold start » : l'AI répondait en 520 ms avant l'appel.
- Cause isolée : le backend local présente sa clé locale périmée
  (paire locale toujours en MISMATCH, fichiers inchangés depuis le diagnostic).
  La restitution `MATCH` de l'opérateur porte sur la paire **déployée** —
  cohérent : la chaîne déployée backend→AI est vraisemblablement
  fonctionnelle, seul le poste local est désaligné.
- Tout le reste de la chaîne est désormais **prouvé en conditions réelles
  locales** avec le code actuel : boot, auth, RBAC, upload unifié,
  snapshot, routage vers l'AI live, gestion d'erreur, nettoyage.

## 3. Action opérateur restante (avant tout nouvel essai)

1. Mettre à jour **uniquement** `INTERNAL_API_KEY` dans `backend/.env` local
   avec la valeur déployée (opération locale, ne jamais la transmettre).
2. Vérifier en booléen seul que la paire locale devient `MATCH`
   (comparaison masquée, comme pour la procédure Render).
3. Autoriser explicitement **un** nouvel essai du même script
   (préfixe inchangé : gardes, préchauffage 90 s, un seul appel, nettoyage).

Aucun autre changement n'est requis pour la branche 200 ; la branche 422
(document dégradé) ne sera exercée qu'après un premier 200.

**STOP — essai consommé, nettoyage confirmé. En attente de l'alignement
local de l'opérateur et d'une autorisation distincte pour un nouvel essai.**
