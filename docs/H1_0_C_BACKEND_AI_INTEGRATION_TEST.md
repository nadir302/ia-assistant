# H1.0-C — Test contrôlé Backend → AI

| Champ | Valeur |
|---|---|
| Phase | **H1.0-C — Test contrôlé Backend → AI** |
| Identifiant synthétique du test | `H1.0-C-20261213-001` |
| Décision avant appel | **STOP — préconditions non satisfaites** |
| Appel `/analyze` direct ou via Backend | **Non effectué** |
| Upload de CV | **Non effectué** |
| Compte créé ou utilisé pour le test | **Aucun** |
| Candidature créée | **Aucune** |
| Données personnelles réelles | **Aucune utilisée** |
| Valeurs de secrets affichées, copiées ou journalisées | **Aucune** |
| Fichier créé par cette phase | `docs/H1_0_C_BACKEND_AI_INTEGRATION_TEST.md` uniquement |

> Classification :
> - **VERIFIED** : observé pendant les vérifications préalables H1.0-C.
> - **MANUAL-VERIFIED** : confirmé par les vérifications manuelles du Dashboard Render intégrées à H1.0-B.
> - **CODE-VERIFIED** : confirmé par inspection du code ou du Blueprint.
> - **UNVERIFIED** : non observable avec les accès et informations disponibles.

Aucun parcours d’analyse n’a été exécuté. Ce rapport documente les vérifications préalables et la raison de l’arrêt avant test.

---

## 1. Préconditions

| Précondition obligatoire | État | Preuve / limite |
|---|---|---|
| `AI_SERVICE_URL` pointe vers `https://ia-assistant-2.onrender.com` | **MANUAL-VERIFIED** pour la configuration affichée dans le Dashboard backend | Hérité de la finalisation H1.0-B. L’agent n’a pas relu directement l’environnement Render. |
| `INTERNAL_API_KEY` présente sur le Backend | **MANUAL-VERIFIED** | Présence rapportée manuellement ; valeur ni lue ni affichée. |
| `INTERNAL_API_KEY` présente sur l’AI | **MANUAL-VERIFIED** | Présence rapportée manuellement ; valeur ni lue ni affichée. |
| Comparaison des deux clés internes sans exposer leurs valeurs | **NON SATISFAITE / UNVERIFIED** | Aucune comparaison explicite par empreinte ou opérateur n’a été fournie. H1.0-B indiquait déjà que l’égalité restait **UNVERIFIED**. |
| Le Backend déployé utilise bien la configuration attendue | **UNVERIFIED** | La présence dans le Dashboard ne prouve pas, à elle seule, la prise en compte runtime par le processus déployé. Les health checks automatisés Backend pendant H1.0-C ont expiré au bout de 30 secondes. |
| Compte de test autorisé disponible | **NON SATISFAITE** | Aucun identifiant de test autorisé n’a été fourni pour cette phase. Les comptes démo documentés ont des mots de passe générés lors du seed ; ils ne sont pas présents dans l’environnement local ni dans la documentation. |
| Candidature synthétique prête | **NON SATISFAITE** | Aucune candidature synthétique n’a été identifiée comme prête ni créée, faute de compte de test utilisable. |
| CV synthétique prêt | Disponible localement, mais non utilisé | Un fixture PDF synthétique existe dans les tests AI. Il n’a été ni uploadé ni analysé pendant H1.0-C. |

Conclusion des préconditions : la comparaison des clés et l’existence d’un compte de test autorisé utilisable ne sont pas établies. Conformément à la consigne « Si une condition n’est pas satisfaite, STOP sans effectuer le test », aucun appel d’analyse n’a été lancé.

---

## 2. Configuration vérifiée

### Services identifiés en H1.0-B

- Backend réel rapporté : `ia-assistant-1`, à `https://ia-assistant-1-6gut.onrender.com`.
- Service AI réel rapporté : `ia-assistant-2`, Web Service Docker Free Live, à `https://ia-assistant-2.onrender.com`.
- `AI_SERVICE_URL` backend rapporté : présent et orienté vers `https://ia-assistant-2.onrender.com`.
- Clés internes backend et AI rapportées présentes, sans comparaison d’égalité.

### Vérifications automatisées H1.0-C

Seuls des health checks publics non authentifiés ont été effectués avant l’arrêt :

- Backend : aucune réponse HTTP reçue dans le délai de 30 secondes pour `/health`, puis pour `/health/db`.
- AI réel : `GET https://ia-assistant-2.onrender.com/health` a retourné HTTP 200 avec le JSON Flask/Gunicorn attendu.

Il n’y a donc pas de confirmation automatisée H1.0-C que le processus backend déployé répond ni qu’il utilise effectivement la configuration affichée au moment du test.

---

## 3. Parcours exécuté

Aucun parcours contrôlé Backend → AI n’a été exécuté après les vérifications préalables.

Non effectués :

- inscription ou connexion avec un compte de test ;
- upload du CV synthétique ;
- création d’une candidature ;
- appel authentifié `POST /api/applications/:id/analyze` côté Backend ;
- appel direct `POST /analyze` au service AI ;
- consultation d’un rapport d’analyse généré par ce test.

Le seul parcours réellement tenté est la vérification préalable des health checks publics listée à la section 4.

---

## 4. Résultats HTTP

| Moment d’observation locale | URL | Résultat |
|---|---|---|
| 2026-12-13T21:58:31+01:00 | `GET https://ia-assistant-1-6gut.onrender.com/health` | Aucune réponse reçue ; expiration après 30 secondes. Aucun statut HTTP observable. |
| 2026-12-13T21:59:01+01:00 | `GET https://ia-assistant-1-6gut.onrender.com/health/db` | Aucune réponse reçue ; expiration après 30 secondes. Aucun statut HTTP observable. |
| 2026-12-13T21:59:31+01:00 | `GET https://ia-assistant-2.onrender.com/health` | HTTP **200** ; en-tête `Date: Sun, 13 Dec 2026 22:01:48 GMT` ; JSON `{"service":"hireflow-ai","status":"ok"}` ; `x-render-origin-server: gunicorn`. |

Statut HTTP du service AI pour `/analyze` : **non observable**, car l’endpoint n’a pas été appelé.

Statut HTTP du Backend pour l’analyse : **non applicable**, car aucun appel d’analyse n’a été effectué.

---

## 5. Résultat de l’analyse

- Succès ou échec du parcours : **non exécuté**.
- Score : **absent**.
- Rapport d’analyse final : **absent**.
- Preuves, breakdown ou résumé de qualification : **absents**.
- Code d’erreur métier : **aucun**, faute d’appel `/analyze`.

Ce résultat ne doit pas être interprété comme un échec du service AI : le test contrôlé a été arrêté avant son exécution.

---

## 6. Logs et erreurs

- Journaux Render : **non consultables** dans cette session ; aucune session authentifiée Render n’était disponible automatiquement et aucun journal n’a été fourni pour H1.0-C.
- Journaux Backend : **non observés**.
- Journaux AI : **non observés**.
- Erreurs locales d’observation : expiration `curl` après 30 secondes sur les deux health checks backend.
- Secrets ou données personnelles dans les logs consultés : **aucun**, puisqu’aucun journal applicatif n’a été accessible et qu’aucun parcours authentifié n’a été lancé.

---

## 7. Temps de réponse

- Backend `/health` : **> 30 secondes**, sans réponse reçue avant expiration.
- Backend `/health/db` : **> 30 secondes**, sans réponse reçue avant expiration.
- AI `/health` : réponse reçue dans la fenêtre d’attente de 30 secondes ; durée exacte non instrumentée pendant ce contrôle.
- Analyse Backend → AI : **non mesurée**, car non exécutée.

---

## 8. Anomalies

1. **Égalité des clés internes non établie**  
   Les présences backend et AI sont rapportées manuellement, mais aucune comparaison explicite sans exposition n’a été effectuée. La précondition obligatoire n’est donc pas satisfaite.

2. **Aucun compte de test autorisé utilisable identifié**  
   La documentation du projet mentionne des comptes démo synthétiques, mais leurs mots de passe sont générés lors du seed et ne sont ni dans la documentation ni dans l’environnement local contrôlé. Aucun autre compte de test autorisé n’a été fourni. Aucune connexion n’a été tentée avec des identifiants devinés ou réutilisés.

3. **Backend non responsive pendant les health checks préalables H1.0-C**  
   Les deux contrôles backend ont expiré après 30 secondes, alors que des health checks automatisés précédents avaient retourné HTTP 200. La cause n’est pas établie : démarrage à froid, état d’instance, routage ou autre condition Render restent **UNVERIFIED** sans journaux.

4. **Prise en compte runtime non confirmée**  
   Même si `AI_SERVICE_URL` est présent dans le Dashboard selon H1.0-B, il n’a pas été confirmé que le processus backend actuellement déployé utilise cette configuration au moment du test.

---

## 9. Nettoyage

- Compte créé : **aucun**.
- CV uploadé : **aucun**.
- Candidature créée : **aucune**.
- Analyse créée : **aucune**.
- Fichier métier modifié : **aucun**.
- Élément à nettoyer immédiatement : **aucun**.

Le fixture PDF synthétique local n’a pas été uploadé ; il reste à sa place dans l’environnement de test du dépôt et ne constitue pas une donnée de production créée par H1.0-C.

Si un test est autorisé ultérieurement, les éléments créés à identifier et à traiter avant nettoyage seront notamment le compte de test, les CV uploadés, la candidature, le snapshot CV et l’éventuelle analyse associée. Aucune suppression ne devra être effectuée sans vérification des dépendances et autorisation explicite.

---

## 10. Conclusion et recommandations

### Conclusion

**H1.0-C est arrêté avant l’exécution du test contrôlé.**

Le service AI réel `ia-assistant-2` répond à son health check public, mais :

- l’égalité des clés internes n’est pas vérifiée ;
- l’utilisation runtime de la configuration par le backend déployé n’est pas confirmée ;
- le backend n’a pas répondu aux health checks préalables H1.0-C dans le délai de 30 secondes ;
- aucun compte de test autorisé avec identifiants utilisables n’a été confirmé ;
- aucun parcours upload → candidature → analyse n’a donc été exécuté.

Aucun rapport d’analyse n’a été produit par ce test. La connexion Backend → AI reste **non validée de bout en bout**.

### Recommandations avant reprise

1. Faire effectuer par un opérateur autorisé une comparaison booléenne des deux clés internes, par empreinte non réversible ou confirmation explicite dans Render, puis ne communiquer que le résultat `equal` ou `not equal`, sans aucune valeur.
2. Fournir ou confirmer l’existence d’un compte de test exclusivement synthétique, avec un moyen sûr de l’utiliser sans inscrire de mot de passe dans ce rapport.
3. Confirmer, par les journaux ou l’état de déploiement Render, que le backend déployé a pris en compte `AI_SERVICE_URL` et répond normalement.
4. Autoriser explicitement la création d’une seule candidature synthétique et préciser les règles de conservation ou de nettoyage.
5. Relancer alors un seul parcours contrôlé, sans répétition, puis documenter les statuts HTTP, le temps de réponse, le rapport retourné et les journaux disponibles.

Aucun changement de code, de variable d’environnement, de service Render ou de base de données n’a été effectué. Aucune migration, aucun Blueprint Sync, aucun redéploiement, aucun appel direct `/analyze` et aucun appel Backend d’analyse n’ont été réalisés.

**STOP — attendre une autorisation explicite avant toute reprise du test ou correction.**
