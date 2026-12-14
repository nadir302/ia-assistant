# Plan de test contrôlé `/analyze` (proposition — aucun test exécuté)

| Champ | Valeur |
|---|---|
| Objet | Proposer le protocole du prochain test Backend→AI contrôlé (successeur de H1.0-F) |
| État | **Proposition uniquement — aucun appel `/analyze` n'est lancé** |
| Prérequis bloquants | Restitution opérateur (`MATCH`) + redéploiements autorisés (§5) |

---

## 1. Objectif

Établir, en une seule tentative contrôlée et nettoyée, si la chaîne
backend local → service AI en ligne répond **200** avec persistance correcte,
puis la branche 422 sur document dégradé — sans jamais toucher la production.

## 2. Prérequis (tous requis avant le jour J)

1. Procédure opérateur Render exécutée : clés déployées confirmées `MATCH`
   (ou alignées + les deux services redéployés, sur autorisation distincte).
2. `AI_SERVICE_URL` du backend local pointant sur l'hôte live
   `ia-assistant-2.onrender.com` (vérifié par nom/hôte uniquement).
3. Base de **test** uniquement : le backend local doit démarrer avec
   `DATABASE_URL_TEST` (branche/base de test dédiée) — **jamais**
   `DATABASE_URL` de production. Contrôle avant démarrage : afficher le
   nom/la base de la connexion (jamais les identifiants) et vérifier qu'il
   s'agit de la base de test.
4. CV **synthétique** uniquement (fixture générée type `STRONG_CV`, aucune
   donnée réelle) + offre synthétique associée.
5. Nettoyage préparé à l'avance : identifiants des lignes créées
   (application/analyse de test) pour suppression immédiate après vérification.

## 3. Déroulé proposé

1. **Préchauffage (délai d'attente 90 s)** : sonder `GET /health` du service
   AI live toutes les ~10 s, **90 s maximum**, jusqu'à HTTP 200 — les cold
   starts observés (19–41 s) rendent cette étape nécessaire pour ne pas
   confondre un timeout de démarrage avec un échec d'authentification.
   Même préchauffage court du backend local (démarrage local, pas de sleep).
2. **Démarrage backend local** sur la base de test, avec
   `AI_SERVICE_TIMEOUT_MS` relevé pour le test uniquement (ex. 90000) afin
   d'absorber un cold start résiduel sans masquer un vrai 401.
3. **Appel unique nominal** : `POST /api/applications/:id/analyze` (route
   existante, authentification recruteur de test) avec le CV synthétique.
   Attendu si les clés sont alignées : **200**, réponse contenant
   `document_quality`, `score_coverage`, `preferred_bonus` **uniquement si
   le code déployé les contient** (le déployé pré-H1 ne les aura pas : un 200
   sans ces champs établit seulement la chaîne, pas la version — cf. §5).
4. **Vérification de persistance** : ligne `AIAnalysis` créée sur la base de
   test (score, résumé, version) puis **suppression immédiate** de
   l'application et de l'analyse de test ; contrôle qu'aucune ligne ne subsiste.
5. **Appel unique dégradé** (seulement si l'étape 3 réussit) : même CV rendu
   `UNRELIABLE` (lignes dupliquées) → attendu **422** avec code transmis
   (`DOCUMENT_UNRELIABLE` si le déployé inclut H1.2, sinon le code du code
   déployé) — établit la branche de transmission 422 en runtime.
6. **Arrêt du backend local**, journalisation des seuls codes HTTP et délais
   (aucun contenu de CV, aucune valeur de secret).

## 4. Critères d'arrêt immédiat

- Base de test non confirmée à l'étape 2 → ne pas démarrer.
- `GET /health` sans 200 après 90 s → reporter (infrastructure), ne pas
  interpréter comme échec d'authentification.
- Réponse 500 `AI_SERVICE_ERROR` à l'étape 3 → diagnostic inchangé (401 amont
  probable) : **un seul essai**, pas de boucle de tentatives ; retour au §6
  du diagnostic H1.0-F (hypothèses a/b/c).
- Toute occurrence d'une valeur de secret dans un log → arrêt et rotation
  via procédure (§6 M1 du diagnostic) avant reprise.

## 5. Lecture des résultats possibles

| Résultat | Conclusion |
|---|---|
| 200 + persistance puis nettoyage OK | Chaîne Backend→AI restaurée (runtime) ; version déployée à recouper avec les champs présents dans la réponse |
| 200 sans champs H1.x | Chaîne OK mais déployé = code pré-H1 (attendu tant que M3 non autorisé) |
| 422 transmis correctement | Branche d'erreur nominale vérifiée |
| 500 `AI_SERVICE_ERROR` | Blocage inchangé : clés déployées toujours non alignées (retour §6 diagnostic) |
| 502/504/timeout après préchauffage complet | Problème d'infrastructure/délai, distinct de l'authentification |

## 6. Ce plan n'autorise rien à lui seul

Exécution = autorisation distincte, après restitution `MATCH` de l'opérateur
et confirmation des redéploiements. Aucun déploiement de code H1.x n'est
impliqué par ce test (le backend local peut être aligné sur la branche, le
service AI reste celui déployé).

**STOP — proposition uniquement, aucun appel `/analyze` effectué.**
