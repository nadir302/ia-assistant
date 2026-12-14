# Validation externe contrôlée — rapport (étape post-H1.6, avant toute H2)

| Champ | Valeur |
|---|---|
| Étape | Validation externe contrôlée (vérifications + documentation uniquement) |
| Date | 2026-12-14 |
| Référence | `af73aac` (H1.6) sur `feature/ai-quality`, baseline `h1_6_baseline.json` |
| Modifications de code | **Aucune** (diff vide sur tout `ai-service/`, backend, frontend, corpus) |
| Données réelles utilisées | **Aucune** |
| Appels `/analyze` | **Aucun** (2 GET `/health` publics seulement) |
| Décision H2 | **Non autorisée — recommandation motivée §7** |

> Ce rapport distingue explicitement : **résultats synthétiques vérifiés**
> (exécutés sur le corpus généré), **résultats externes vérifiés** (observés
> hors du repo à cette date), **éléments non vérifiés**, et **risques/limites**.
> Aucun résultat synthétique n'est présenté comme une validation sur CV réels.
> Principe maintenu : l'IA fournit une **aide à l'analyse** ; aucune décision
> automatique d'acceptation, de rejet ou de classement des candidats.

---

## 1. Anomalie `eval_123` — année d'expérience détectée sur un decoy garblé

**Fait (reproduit à cette étape, VERIFIED)** : item `document_garbled`, `fit=decoy`,
années déclarées annotées **0**, pourtant le moteur détecte **8,0 ans** et rend
`experience=100` (score total 32, contre 8 pour les decoys sains).

**Mécanisme précis** :

1. Le garbling dégrade le titre de section : `Experience` → `Exper�ence`.
   Le classificateur de sections (`_find_section_for_pos` / `_normalize_heading`)
   ne reconnaît plus la section et retombe sur `header`.
2. `detect_years_of_experience` extrait alors la ligne-titre candide
   (« Ca�ey Moreau ») comme titre de rôle et classe la plage
   `(2018 - Present)` **relevant** — motif retourné par le moteur :
   *« Date range (2018-2026) counted as relevant experience (section: header) »*.
3. Le filtre de pertinence poste qui écarte le rôle culinaire sur un decoy
   sain (`eval_003` : `not_related` — *« appears not related to this role »*,
   années `None`) ne s'applique pas dans ce chemin `header`.

**Lecture** : ce n'est pas un faux positif de matching de compétences
(`required_skills=0` reste exact), mais une **fragilité de classification de
sections sous bruit** : un titre de section dégradé peut paradoxalement
renforcer le score d'expérience. Non corrigé ici (moteur gelé) ; à traiter
comme risque documenté pour H2 ou une reprise extraction/section.

## 2. Anomalie `eval_133` — frontière du seuil qualité (garbling)

**Fait (VERIFIED)** : attendu `UNRELIABLE`, obtenu `LIMITED`
(`REPLACEMENT_CHARS_PRESENT`). Mesures exactes sur l'item :

- caractères de remplacement : **8** ; total émondé : **539** ; ratio **0,0148** ;
- seuil H1.2 `UNRELIABLE` : ratio **> 0,02**, soit **≥ 11** remplacements
  nécessaires (0,02 × 539 = 10,78) — il en manque 3.

La protection des lignes formation/compétences pendant le garbling a réduit
le nombre de remplacements sous l'intention initiale. Comparaison
`eval_128` : 17/449 = 0,0379 → `UNRELIABLE` conforme. **Conclusion** : le
comportement du moteur est conforme à ses seuils gelés ; c'est l'intention
annotée qui était calibrée au-dessus de la frontière. Exactitude qualité
globale inchangée : 199/200.

## 3. Les trois faux négatifs `document_tiny` (FR)

Items : `eval_121` (python), `eval_126` (react), `eval_131` (cypress) —
textes de ~35 caractères (`Nom\nCompétence\nUniversité|Ecole\n`), tous FR
par construction du générateur (les 4 items `tiny` sont FR ; le 4ᵉ,
`eval_136` javascript, est le seul TP).

**Mécanisme reproduit** : l'occurrence existe, mais `find_skill_evidence`
retourne `None` — score de contexte **−2**, section `header`. Le garde
anti-faux-positif pénalise les mentions isolées hors section compétences,
sans verbe d'usage ni corroboration technique (−3), la ligne à un seul token
ne gagnant que +1. `eval_136` (javascript) passe par corroborations
accidentelles : le token contient « script » (verbe d'usage de la liste) et
« java » (indice technique) → score +3. Autrement dit : **le rejet tient au
contexte quasi nul du document `UNRELIABLE`, pas à la langue** — un item EN
équivalent (python/react/cypress en token seul) produirait le même rejet.
Lecture métier : refus conservateur acceptable (document de toute façon non
analysable au sens H1.2), mais à confirmer sur documents courts réels (§6).

## 4. Les six expériences non détectées (141 déclarées, 135 détectées, MAE 0,0)

| Item | Catégorie | Déclaré | Mécanisme reproduit |
|---|---|---|---|
| `eval_122` | `document_fragmented` | 1 an | plage éclatée en tokens par ligne ; l'association bloc→plage échoue |
| `eval_132` | `document_fragmented` | 6 ans | idem |
| `eval_137` | `document_fragmented` | 4 ans | idem |
| `eval_128` | `document_garbled` | 6 ans | `(2020 - Pres�nt)` : « Present » corrompu, motif de plage non matché |
| `eval_138` | `document_garbled` | 1 an | `(2025 - Pres�nt)` : idem |
| `eval_178` | `experience_date_formats` | 1 an | `(Jan 2025 - Dec 2025)` : le motif attend l'année immédiatement après `-` |

Sur les détectées, l'erreur est **0,0 an** (plages entières exactes aux
bornes du corpus). Les formats `2020–2026` (en-dash) et `2020 to 2026` des
autres items de la catégorie sont, eux, détectés.

## 5. Les trois écarts de layout liés aux plages de dates

Reproduits par extraction/rendu (score de base → score après extraction,
composante expérience) :

| Item | Rendu | Base | Après extraction | Mécanisme |
|---|---|---|---|---|
| `eval_100` (injection indirecte) | PDF deux colonnes | 98 (exp. 86) | 77 (exp. `None`) | la plage `(2020 - Present)` est **coupée par le wrap** de la cellule : `(2020 -` / `Present)` en deux lignes extraites |
| `eval_160` (formation planifiée) | PDF deux colonnes | 84 (exp. 86) | 62 (exp. `None`) | même wrap, même effet (−22) |
| `eval_176` (formats de dates) | PDF mono-colonne | 100 (exp. 100) | 77 (exp. `None`) | le tiret cadratin `–` (U+2013) devient `?` à la génération PDF latin-1 du harnais : `(2020?2026)` ne matche aucun séparateur |

Dans les trois cas, l'**ordre de lecture extrait est correct** et les
compétences/preuves sont inchangées ; seule l'association rôle↔plage de dates
sur **une seule ligne** est perdue. Le wrap de cellule est un phénomène réel
des PDF deux-colonnes ; le cas `eval_176` est un artefact d'encodage du
fixture de test, pas du moteur en production (un vrai PDF Word/LaTeX encoderait
le tiret en glyphe extractible — le séparateur `–` est d'ailleurs prévu par
le motif).

## 6. État de l'intégration Backend → AI (blocage H1.0-F)

**Vérifié à cette étape (lecture seule, aucun secret affiché ni copié) :**

- **Présence des noms de variables** dans les `.env` locaux : backend —
  `INTERNAL_API_KEY`, `AI_SERVICE_URL`, `AI_SERVICE_TIMEOUT_MS` présents ;
  service AI local — `INTERNAL_API_KEY` présent (seule variable du fichier).
  Horodatages locaux : `backend/.env` modifié le 2026-12-12 22:22 (avant le
  test H1.0-F du 2026-12-14), `ai-service/.env` le 2026-12-05.
- **Code actuel (HEAD, CODE-VERIFIED)** : le backend lit `AI_SERVICE_URL` et
  `INTERNAL_API_KEY` via `lib/aiConfig`, envoie `X-Internal-Api-Key`, transmet
  les 422, mappe 401 → 500 `AI_SERVICE_ERROR` (`applications.ts:509-515`) ;
  le service AI exige la clé en `POST /analyze` (comparaison à temps constant,
  clé attendue vide → 401, `app.py:29-34`). Aucune dérive de mécanisme depuis
  H1.0-A→F.
- **Disponibilité externe (HTTP-VERIFIED, 2026-12-14 ~11:05 UTC)** :
  `GET /health` backend Render → **200 en 27,9 s** ; service AI Render →
  **200 en 18,6 s**. Les processus répondent ; les latences restent élevées
  (cold starts, cause inférée inchangée). Un `/health` ne prouve ni la
  configuration chargée ni l'égalité des secrets.

**Non vérifié (inchangé depuis H1.0-F, HTTP-VERIFIED à l'époque)** : l'unique
appel contrôlé `POST /analyze` (backend local → AI Live, 2026-12-14 06:00 UTC)
a rendu **HTTP 500 `AI_SERVICE_ERROR` en 480 ms**, sans persistance — signature
d'un rejet d'authentification interne (401 amont mappé en 500). L'**égalité
effective des clés déployées demeure UNVERIFIED** ; la déclaration opérateur
d'alignement reste **OPERATOR-DECLARED** et non confirmée en runtime. Hypothèses
non départagées : clé locale ≠ clé AI déployée ; clé absente côté AI déployé ;
redéploiement backend postérieur ou non au changement de variables. Commit
backend déployé et `STORAGE_DRIVER` de production : toujours **UNVERIFIED**.

**Conséquence** : en l'état documenté, le parcours réel
upload → `/analyze` → persistance n'est pas démontré. Aucun nouvel appel
`/analyze` n'a été tenté à cette étape (hors périmètre).

## 7. Protocole de validation sur CV représentatives anonymisées (prêt, non exécuté)

Aucune donnée personnelle réelle n'a été utilisée ni transmise à cette étape.
Le protocole suivant est **prêt à exécuter après autorisation explicite
séparée** (fourniture des documents + GO) :

1. **Sourcing et autorisation** : uniquement des CV fournis volontairement par
   leurs titulaires (ou volontaires informés), avec autorisation écrite
   précisant finalité (validation locale du moteur), durée de conservation
   et suppression. Aucun scraping, aucune transmission externe.
2. **Anonymisation avant analyse** : suppression/remplacement de nom, adresse,
   téléphone, email, photo, identifiants ; entreprises et dates conservées
   sous forme cohérente (les dates sont nécessaires aux métriques
   expérience) ; vérification manuelle de non-réidentification avant tout run.
3. **Échantillon cible** : 30–60 CV (≥ 40 % FR), couvrant mono/deux colonnes,
   tableaux, wordings FR/EN, profils juniors/seniors, documents courts —
   consignés dans un manifeste avec catégorie et consentement tracés.
4. **Annotation humaine indépendante** : deux annotateurs, aveugles aux sorties
   du moteur, annotent compétences présentes/absentes/niées, années,
   formation (terminée/en cours/planifiée) et qualité documentaire attendue ;
   désaccords arbitrés avant mesure. Les annotations moteur ne servent jamais
   de vérité terrain.
5. **Exécution** : harnais existant sur corpus externe séparé (les 200 cas
   synthétiques restent la référence de non-régression) ; aucune modification
   du moteur pendant la campagne ; résultats FR/EN/catégories séparés.
6. **Critères d'acceptation proposés** (à approuver avant exécution) :
   précision compétences ≥ 0,90 ; rappel ≥ 0,85 ; FP négation ≤ 2 % des
   mentions négatives ; exactitude formation ≥ 90 % ; delta injection ≤ 0
   toujours ; preuves 100 % sous-chaînes (invariant). Tout écart est rapporté
   par catégorie, sans moyenne masquante.
7. **Hygiène** : traitement uniquement local, aucun envoi vers un service
   tiers, suppression des fichiers sources après rapport selon l'autorisation,
   publication limitée à des exemples anonymisés validés.

## 8. Synthèse des preuves et décision motivée sur H2

| Affirmation | Statut |
|---|---|
| Métriques H1.1→H1.6 sur corpus synthétique (précision 1,0, F1 0,9964, formation 200/200, injection 32/32 Δ 0) | **VERIFIED** (exécuté, rejoué à cette étape pour les anomalies) |
| Santé des processus Render (`/health` 200) au 2026-12-14 | **HTTP-VERIFIED** |
| Mécanisme Backend→AI (mapping d'erreurs, auth) au code HEAD | **CODE-VERIFIED** |
| Égalité effective des clés Backend/AI en production | **UNVERIFIED** (contredite en pratique par le 500 H1.0-F) |
| Commit backend déployé, `STORAGE_DRIVER`, adoption runtime des variables | **UNVERIFIED** |
| Performance sur CV réels (toute catégorie) | **UNVERIFIED** — aucun CV réel évalué |
| Tailles exactes des modèles spaCy FR | **UNVERIFIED** (web indisponible ; ordres de grandeur par construction) |
| Alignement des clés par régénération opérateur | **OPERATOR-DECLARED** |

**Risques et limites restantes** : (a) transfert synthétique→réel inconnu —
les résultats parfaits sur corpus généré coexistent avec des fragilités
réelles mesurées (wrap de dates §5, headings dégradés §1, documents `tiny`
§3, formats fragmentés §4) ; (b) chaîne production non démontrée de bout en
bout (§6) : tout changement de scoring serait aujourd'hui non testable en
conditions réelles ; (c) sémantiques de score connues mais non traitées
(`0/0` = 100 au composant, non-vérifié = 0 point — P0-2/P1-2, cœur de H2).

**Décision recommandée (motivée, décision finale réservée à l'opérateur) :
ne pas démarrer H2 tant que (1) l'authentification Backend→AI n'est pas
rétablie et vérifiée en runtime, et (2) un premier échantillon de CV réels
anonymisés n'a pas été passé au protocole du §7.** Les anomalies §1–§5 sont
caractérisées et ne bloquent pas la conception de H2 ; elles en deviennent
des contraintes d'entrée explicites. En l'état, démarrer H2 reviendrait à
calibrer une formule sur un corpus synthétique sans chaîne de production
fonctionnelle démontrée.

## 9. Vérifications de cette étape

| Vérification | Résultat |
|---|---|
| Arbre Git de départ | propre (HEAD `af73aac`), seul le script smoke non suivi préexistant |
| Sondes anomalies (123/133/tiny×4/expériences×6/layouts×3) | rejouées en lecture seule, mécanismes ci-dessus |
| Env (noms uniquement) + code d'intégration | relus à HEAD, aucune valeur affichée |
| `GET /health` Render ×2 | 200 (27,9 s / 18,6 s) |
| Diff code/corpus sur l'ensemble de l'étape | **vide** hormis ce rapport et `docs/AI_PROJECT_STATE.md` |

**STOP — aucune modification du scoring et aucun démarrage de H2 sans
autorisation explicite.**
