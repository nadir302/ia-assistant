# H1.0-E — Backend / AI Configuration Audit

| Champ | Valeur |
|---|---|
| Phase | **H1.0-E — BACKEND / AI CONFIGURATION AUDIT** |
| Mode | **Lecture seule, sans exécution d’analyse** |
| Date des observations | 2026-12-14 |
| Branche inspectée | `main` |
| HEAD local inspecté | `94f689d` |
| Appels live effectués | Uniquement `GET /health` publics sur le Backend et l’AI |
| Appel `/analyze` | **Non effectué** |
| Upload, compte ou candidature créé | **Aucun** |
| Modification de code, configuration ou service | **Aucune** |
| Valeurs de secrets lues, affichées, copiées ou journalisées | **Aucune** |
| Fichier créé par cette phase | `docs/H1_0_E_CONFIGURATION_AUDIT.md` uniquement |

> Classification :
> - **CODE-VERIFIED** : confirmé par le code inspecté, `render.yaml` ou l’historique Git suivi.
> - **HTTP-VERIFIED** : confirmé par une réponse HTTP publique observée pendant H1.0-E.
> - **DASHBOARD-VERIFIED** : confirmé par les vérifications manuelles du Dashboard Render intégrées à H1.0-B ; il ne s’agit pas d’un accès authentifié automatisé de l’agent pendant H1.0-E.
> - **RUNTIME-VERIFIED** : il est directement établi que le processus déployé utilise la configuration concernée.
> - **UNVERIFIED** : non établi avec les moyens autorisés disponibles.

La présence d’une variable dans le Dashboard ne suffit pas à la classer **RUNTIME-VERIFIED**.

---

## 1. Comment le Backend lit `AI_SERVICE_URL`

Source : `backend/src/lib/aiConfig.ts`.

**CODE-VERIFIED**

- `getAiServiceUrl()` lit `process.env.AI_SERVICE_URL` dynamiquement à chaque appel.
- Si la variable est absente ou vide, le repli est `http://localhost:5000`.
- Une seule barre oblique finale est retirée lorsqu’elle est présente.
- Aucune validation de joignabilité ou d’identité du service cible n’est faite dans cette fonction.

Source : `backend/src/index.ts`.

- Au démarrage, `validateAiConfigForStartup()` puis `validateProductionEnv()` sont appelées avant l’écoute HTTP.
- Si `NODE_ENV` vaut `production`, `validateProductionEnv()` exige la présence de `AI_SERVICE_URL`.
- Dans ce même mode, une URL AI en `localhost`, `127.0.0.1` ou `[::1]` est rejetée.
- Aucune vérification ne confirme que l’URL pointe vers `https://ia-assistant-2.onrender.com`, ni que le service répond.

Source : `backend/src/routes/applications.ts`, fonction `callAiService`.

- L’appel est construit sous la forme `${getAiServiceUrl()}/analyze`.
- La méthode est `POST`, en multipart, avec le PDF dans `cv` et le JSON du poste dans `job`.
- Le header `X-Internal-Api-Key` est alimenté à chaque appel par `getInternalApiKey()`.
- Le timeout provient de `AI_SERVICE_TIMEOUT_MS`, sinon `AI_TIMEOUT_MS`, sinon 30 000 ms par défaut ; il est appliqué avec `AbortController`.
- Les réponses AI sont mappées ainsi : 422 transmis, 401 transformé en 500, autre non-2xx en 502, réponse 200 invalide en 502, timeout en 504, erreurs de connexion retentées une fois puis 503.

Aucun de ces appels n’a été exécuté pendant H1.0-E.

---

## 2. Comment `INTERNAL_API_KEY` est utilisée

### 2.1 Backend

**CODE-VERIFIED**

- `getInternalApiKey()` lit dynamiquement `process.env.INTERNAL_API_KEY` à chaque appel AI.
- Si elle est absente ou vide, le header est envoyé avec une chaîne vide.
- En production, `validateAiConfigForStartup()` rejette une clé absente ou égale à une valeur par défaut de développement explicitement listée dans le code.
- `validateProductionEnv()` exige en outre, en production, une longueur minimale de 16 caractères pour `INTERNAL_API_KEY`.
- Aucune valeur n’est affichée dans les erreurs de validation inspectées.

### 2.2 Service AI

**CODE-VERIFIED**

- `ai-service/config.py` lit `INTERNAL_API_KEY` au chargement du module.
- `ai-service/app.py` relit dynamiquement la variable à chaque contrôle, avec repli sur la valeur importée si le résultat dynamique est vide.
- `GET /health` ne requiert pas la clé.
- `POST /analyze` exige le header `X-Internal-Api-Key` et le compare en temps constant avec la clé attendue.
- Si la clé attendue est vide ou si la valeur fournie diffère, Flask retourne HTTP 401.
- La validation de démarrage Flask vérifiant la clé en production n’est appelée que dans le bloc `__main__` ; elle n’est pas exécutée lorsque Gunicorn importe `app:app`.

Aucun des deux endpoints protégés n’a été appelé pendant H1.0-E.

---

## 3. Informations Dashboard disponibles

Les éléments suivants proviennent des vérifications manuelles du Dashboard Render déjà intégrées à H1.0-B. Ils sont classés **DASHBOARD-VERIFIED**, et non **RUNTIME-VERIFIED**.

| Élément | Information rapportée |
|---|---|
| Backend | Service affiché `ia-assistant-1`, URL `https://ia-assistant-1-6gut.onrender.com` |
| Service AI | Service affiché `ia-assistant-2`, Web Service Docker Free, deployment Live |
| AI repository / branche / commit affichés | `nadir302/ia-assistant` / `main` / `342e6cf` |
| URL AI publique | `https://ia-assistant-2.onrender.com` |
| `AI_SERVICE_URL` backend | Présent et orienté vers `https://ia-assistant-2.onrender.com` |
| `INTERNAL_API_KEY` backend | Présent ; valeur non affichée |
| `INTERNAL_API_KEY` AI | Présent selon la vérification manuelle ; valeur non affichée |

Limite essentielle : ces informations établissent la configuration affichée dans le Dashboard au moment de la vérification manuelle. Elles ne prouvent pas que le processus backend actuellement déployé a chargé ces valeurs, ni qu’un éventuel changement de variable a été suivi d’un redéploiement.

---

## 4. Comparaison des clés internes

Résultat de comparaison autorisée :

```text
unverified
```

Justification :

- L’agent ne dispose pas, dans cette session, d’un accès authentifié Render en lecture seule permettant de demander aux deux services déployés une comparaison booléenne de leurs clés sans exposer les valeurs.
- Aucun endpoint public de santé ne fournit de preuve sur les clés internes.
- Comparer les valeurs locales ne prouverait pas l’égalité des valeurs déployées sur Render et nécessiterait en outre un accès aux secrets, interdit par la phase.
- Aucune valeur n’a été lue, copiée, calculée à partir d’un secret, journalisée ou enregistrée pour produire un résultat différent de `unverified`.

L’égalité entre la clé effectivement utilisée par le Backend déployé et celle effectivement utilisée par l’AI déployée reste donc **UNVERIFIED**.

---

## 5. Confirmation de l’URL AI attendue

URL attendue :

```text
https://ia-assistant-2.onrender.com
```

| Contrôle | Résultat | Classification |
|---|---|---|
| Le Dashboard backend rapporte `AI_SERVICE_URL` orienté vers cette URL | Oui | **DASHBOARD-VERIFIED** |
| Cet hôte sert le health check Flask/Gunicorn `hireflow-ai` | Oui, pendant H1.0-E | **HTTP-VERIFIED** |
| Le code backend construirait `${AI_SERVICE_URL}/analyze` à partir de la variable | Oui | **CODE-VERIFIED** |
| Le processus backend actuellement déployé utilise effectivement cette URL en runtime | Non établi | **UNVERIFIED** |

La cible configurée rapportée correspond donc à l’URL attendue, mais son utilisation effective par le processus déployé n’est pas **RUNTIME-VERIFIED**.

---

## 6. Endpoints publics `/health`

Chaque endpoint a été appelé une fois pendant H1.0-E, sans authentification et sans appel `/analyze`.

| Service | URL | Date HTTP de réponse | Durée totale | Statut |
|---|---|---|---:|---:|
| Backend `ia-assistant-1` | `https://ia-assistant-1-6gut.onrender.com/health` | `Mon, 14 Dec 2026 06:44:36 GMT` | 41,473 s | **200**, `{"service":"hireflow-api","status":"ok",...}` |
| AI `ia-assistant-2` | `https://ia-assistant-2.onrender.com/health` | `Mon, 14 Dec 2026 06:44:57 GMT` | 20,809 s | **200**, `{"service":"hireflow-ai","status":"ok"}` |

Classification : **HTTP-VERIFIED** pour la disponibilité des deux health checks au moment des appels.

Ces réponses prouvent que les deux processus/services ont répondu. Elles ne prouvent ni la valeur runtime de `AI_SERVICE_URL`, ni celle des clés internes, ni le succès d’un futur appel `/analyze`.

Les délais élevés sont observés, mais leur cause précise reste **UNVERIFIED**. Un démarrage à froid peut être évoqué comme hypothèse, sans être présenté comme un fait.

---

## 7. Informations runtime disponibles

Aucun endpoint de santé inspecté ne retourne d’information de configuration. Les réponses observées se limitent au nom applicatif du service, à l’état et, pour le backend, à un timestamp.

Éléments liés au runtime :

- le Backend a répondu à son health check déployé ;
- l’AI a répondu avec un en-tête d’origine `gunicorn` ;
- aucune valeur de variable d’environnement n’est observable par ces réponses ;
- aucun journal Render authentifié n’a été accessible dans cette session.

Aucun élément du lien Backend → AI n’atteint donc le niveau **RUNTIME-VERIFIED** dans H1.0-E.

Précision sur les versions :

- le commit AI affiché dans le Dashboard est `342e6cf` ;
- une comparaison Git antérieure entre `342e6cf` et le HEAD local `94f689d` n’a montré aucune différence dans les fichiers suivis de `ai-service` ;
- le commit réellement déployé du Backend n’a pas été fourni par le Dashboard dans les informations intégrées, donc l’équivalence exacte du code Backend déployé avec le HEAD local reste **UNVERIFIED**.

---

## 8. Matrice de classification

| Élément | Code / Blueprint | Dashboard | HTTP public | Runtime déployé |
|---|---|---|---|---|
| Lecture dynamique de `AI_SERVICE_URL` | **CODE-VERIFIED** | Sans objet | Sans objet | Comportement du code déployé **UNVERIFIED** si la version diffère |
| URL configurée backend | **CODE-VERIFIED** comme mécanisme | **DASHBOARD-VERIFIED** : présente vers l’URL attendue | Hôte AI joignable en `/health` | **UNVERIFIED** |
| Envoi du header interne par le Backend | **CODE-VERIFIED** | Clé backend présente | Non testé sans appel protégé | **UNVERIFIED** |
| Contrôle du header par l’AI | **CODE-VERIFIED** | Clé AI présente | Non testé sans appel protégé | **UNVERIFIED** |
| Égalité des clés | Nécessaire au fonctionnement | Présences seulement | Non observable par `/health` | **UNVERIFIED** |
| Timeout AI backend | **CODE-VERIFIED** : variable ou défaut 30 000 ms | Valeur runtime non fournie | Non mesuré, aucun appel | **UNVERIFIED** |
| Backend `/health` | **CODE-VERIFIED** | Service identifié | **HTTP-VERIFIED** | Processus responsive au moment du contrôle |
| AI `/health` | **CODE-VERIFIED** | Service Live identifié | **HTTP-VERIFIED** | Processus responsive au moment du contrôle |

---

## 9. Risques et blocages

1. **Égalité des clés non établie**  
   Si les clés diffèrent, Flask retournerait 401 et le Backend le mapperait en HTTP 500. Ce comportement est **CODE-VERIFIED**, mais aucune conclusion ne peut être tirée sans comparaison autorisée ou test contrôlé distinct.

2. **Configuration Dashboard ≠ preuve runtime**  
   Une variable affichée peut nécessiter un redéploiement pour être prise en compte par le processus en cours. Le Dashboard seul ne lève pas ce doute.

3. **Latence de démarrage observée**  
   Les health checks ont pris 41,473 s pour le Backend et 20,809 s pour l’AI pendant H1.0-E. Le timeout par défaut du code Backend pour un futur appel AI est de 30 secondes. Aucune cause n’est affirmée, mais cette latence doit être prise en compte avant tout test contrôlé.

4. **Repli local possible si la variable runtime est absente**  
   Le code Backend retombe sur `http://localhost:5000` hors validation de production effective. Le Dashboard rapporte la présence de la variable, mais pas son chargement runtime.

5. **Validation AI de démarrage incomplète sous Gunicorn**  
   L’absence de clé AI ne serait détectée qu’à l’appel protégé, sous forme de 401, plutôt qu’au démarrage.

---

## 10. Conclusion

- Le mécanisme Backend → AI est **CODE-VERIFIED** : lecture dynamique de l’URL, construction de `/analyze`, header interne dynamique, timeout et mapping d’erreurs.
- La configuration affichée dans le Dashboard est **DASHBOARD-VERIFIED** : Backend `ia-assistant-1`, AI `ia-assistant-2`, `AI_SERVICE_URL` orientée vers l’URL attendue et clés présentes des deux côtés.
- Les deux services sont **HTTP-VERIFIED** sur leurs health checks publics pendant H1.0-E.
- L’égalité des clés retourne `unverified`.
- L’utilisation runtime de l’URL et des clés par les processus déployés reste **UNVERIFIED** ; aucun élément du lien ne peut être classé **RUNTIME-VERIFIED** avec les moyens autorisés de cette session.
- La connexion Backend → AI n’est donc pas entièrement vérifiée et aucun test `/analyze` n’a été effectué.

Aucune modification de code ou de configuration, aucun changement Render/Vercel, aucun redémarrage, aucun redéploiement, aucune migration, aucun upload et aucun appel `/analyze` n’ont été effectués.

**BLOCKED**
