# H1.4 — Fiabilisation des compétences et des preuves

| Champ | Valeur |
|---|---|
| Phase | **H1.4 — fiabilisation des compétences et des preuves** |
| Date d'exécution | 2026-12-14 |
| Branche | `feature/ai-quality` |
| Commit | `fix(h1.4): reliable skill evidence, negation and education proximity` |
| Formule / poids de score | **Inchangés** (diff vide sur `config.py` et sur les lignes de formule du scorer) |
| Migration Prisma | **Aucune** |
| Frontend / UI | **Aucun changement** |
| Dépendance ajoutée | **Aucune** |
| Appel réseau / push / merge | **Aucun** |
| Preuve machine | `eval/baseline/h1_4_baseline.json`, `eval/golden/` (re-gelés, justifiés §5) |

> Autorisation explicite de l'opérateur pour **H1.4 uniquement**. H1.3, H1.5 et
> H1.6 n'ont pas été touchées.

---

## 1. A. Détection des négations (`analyzer/matcher.py`)

**Cause racine mesurée en H1.1** : `find_skill_evidence` ne vérifiait jamais le
contexte négatif, et le verbe d'usage « experience » bonifiait la phrase
« No experience with X » jusqu'à confiance `high`.

**Correctif** : gouvernance de négation par occurrence (`_occurrence_is_negated`).

- Une occurrence est écartée si un indice de négation la gouverne **dans la même
  phrase** (bornes `. ! ? \n ;`), à distance ≤ 48 caractères pour les formes
  composées, ≤ 3 pour les jetons adjacents (`without`, `sans`, `jamais`, `never`).
- Indices couverts EN : `no experience/knowledge/skills/background… with|in|of`,
  `not familiar/skilled/proficient with`, `never used/worked with`, `has never`,
  `unfamiliar with`, `does not know/use`, `doesn't/don't`, `lacks … with`,
  `without …`.
- Indices couverts FR (accentués et non accentués) : `aucune expérience avec|en`,
  `pas d'expérience`, `ne maîtrise/maitrise pas`, `ne connais/connaît pas`,
  `ne sait pas (utiliser)`, `ne possède pas de compétences en`, `aucune
  connaissance de`, `jamais utilisé/programmé/codé`, `sans (aucune) expérience`.
- **Portée limitée à la clause** : `but` / `however` / `mais` / `en revanche` /
  `;` entre l'indice et la compétence annulent la négation (« No experience with
  Python, **but** extensive Java experience » → Java crédité, Python non).
- **Listes coordonnées négées** : « No experience with Python, Java or Go » →
  les trois sont niés.
- **Occurrence positive ultérieure préservée** : seule l'occurrence niée est
  écartée ; « No experience with Python. Professional Python developer… » reste
  matché sur la seconde mention, avec cette preuve-là.
- Forme « compétence en tête » couverte : « Python: none / aucune ».

**Sémantique** : si toutes les occurrences sont niées, la compétence est
**non vérifiée** (`unverified_requirements`, motif explicite « The CV explicitly
states no experience with … »). Le fallback « compétence voisine » du scorer est
désactivé dans ce cas (`skill_is_explicitly_negated`) : une compétence niée
n'est jamais ressuscitée en `partial` via un frère. Jamais présenté comme preuve
d'absence absolue.

## 2. B. Formation (`detect_education_line_status` + scorer)

**Cause racine** : le scorer cherchait « en cours / present / current » dans une
fenêtre de −60/+120 caractères autour de la preuve — y compris dans la section
expérience voisine et dans des lignes de projet sans rapport.

**Correctif** : les marqueurs ne comptent que sur la **ligne de la preuve et ses
lignes immédiatement adjacentes** (diplôme + ligne institution/date de la même
entrée).

- Les 6 faux positifs du corpus sont corrigés (ligne « Final year project
  (2025 - Present) » à +2 lignes, hors fenêtre) ; les 6 formations réellement en
  cours restent détectées (marqueur sur la ligne du diplôme).
- **Terminée / en cours / envisagée** distinguées : `planned` (EN `planned`,
  `to start`, `will start`, `starting in`… ; FR `prévu`, `envisage…`, `à venir`,
  `débutera`, `commencera`, `prochainement`) → statut `unverified`, 0 point,
  note explicite — ni crédité comme terminée, ni comme en cours.
- Avant correctif, la sonde « diplôme terminé » elle-même sortait en `partial`
  (25) à cause du « (2020 - Present) » de l'expérience au-dessus ; elle sort
  maintenant en `matched` (100).

## 3. C. Frontières des compétences (`_compile_skill_pattern`)

| Ambiguïté | Avant | Après |
|---|---|---|
| Java / JavaScript | déjà stricts (`None` croisés) | inchangé, testé |
| C++ ↔ C# ; « C » seul | déjà stricts | inchangé + `C++17` accepté (lookahead lettre) |
| React / React Native | **React Native créditait react (`high`)** | bloqué (`(?!\\s+native)`) |
| Node / Node.js | **Node-RED créditait node.js (`high`)** | bloqué (alias `node` : `(?![\\w-])`) ; « Node » seul = alias historique → node.js, confiance `medium`/`declared` |
| SQL / NoSQL / PostgreSQL | déjà stricts au niveau matcher | inchangé, testé (le scorer peut toujours répondre `partial` via un frère, jamais `matched`) |
| Go / Google | déjà bloqué | inchangé, testé (`Google Cloud` → gcp, pas go ; `Golang` → go) |
| .NET | `.NET`/`ASP.NET` seuls ne créditaient rien (correct) | inchangé, testé ; `.NET C#` crédite c# |

Aucun des 60 canoniques ni de leurs alias n'a été retiré ou renommé.

## 4. D. Qualité des preuves (traçabilité ajoutée, additive)

`find_skill_evidence` retourne désormais `(preuve, confiance, nature, section)` :

- **Nature** déduite de la section du CV de l'occurrence retenue :
  `experience` (section expérience professionnelle), `project` (section
  projets), `declared` (liste de compétences, résumé, en-tête, éducation…).
  Une mention simple n'est donc **plus jamais présentée comme expérience
  professionnelle démontrée**.
- **Confiance justifiée par la nature** : expérience `high` (score ≥ 3) sinon
  `medium` ; projet plafonné à `medium` ; déclaré `medium` en contexte de liste
  nette, `low` si mention incidente.
- **Schéma additif** : `SkillMatch.kind/section`, `EvidenceItem.skill/kind`
  (tous optionnels) ; le scorer remplit `section` réelle au lieu du `skills`
  codé en dur, et rattache chaque `EvidenceItem` à sa compétence et sa nature
  (y compris preuves d'années → `experience`, de formation → `declared`).
- **Backend** : zod étendu en `.optional()` → persisté dans
  `AIAnalysis.analysis` (Json), sans migration ; les anciennes réponses et
  anciens enregistrements restent valides. Texte source exact inchangé
  (invariant sous-chaîne vérifié par le harnais).

## 5. Mesures avant/après (H1.2 → H1.4, même corpus, SHA-256 inchangé)

| Indicateur | H1.2 (avant) | H1.4 (après) |
|---|---|---|
| Compétences TP/FP/FN/TN | 130/**45**/0/105 | 130/**0**/0/150 |
| Précision | 0,7429 | **1,0** |
| Rappel | 1,0 | **1,0** (préservé) |
| F1 | 0,8525 | **1,0** |
| Faux positifs contexte négatif | **45/45** | **0/45** |
| Partial sur exigence absente | 10 | **0** |
| Preuves | 435, 435/435 sous-chaînes | 345, **345/345** sous-chaînes (90 = 45 FP × 2 listes) |
| Formation conforme | 54/60 | **60/60** |
| Faux positifs « in progress » | 6 | **0** (6 réels toujours détectés) |
| Expérience | 45/45, erreur 0,0 | inchangé |
| Injection | 8 paires, Δ 0 ; FR 0/3 | inchangé (H1.5, hors périmètre) |
| PDF 20 / layouts 8 | équivalence parfaite | inchangé (parfait) |
| Déterminisme | 60/60 | 60/60 |
| Scores | moy. 63,68 ; min 20 | moy. 55,17 ; min **8** |

**Par catégorie (nouveau `skills_by_truth`)** : `present` → 130/130 matchés
(1,0) ; `negative_context` → 0/45 matchés (taux FP 0,0) ; `absent` → 0/105
matchés, 0 partial. Par niveau (`skills_by_fit`) : précision/rappel 1,0 pour
`strong`/`partial`/`weak` ; `decoy` 0 TP / 0 FP (précision/rappel nuls au sens
strict, affichés `null` — aucun crédit fantôme).

**Distribution des scores** : 45 CV baissent (ceux portant la phrase négative,
−531 points cumulés), 2 montent (`eval_028` +11, `eval_056` +9 : formation
réparée 25→100 sur des CV `strong`), 13 inchangés. Les CV `decoy` tombent à
**8/100** (au lieu de 20) : le crédit fantôme de négation (+12) a disparu.
La formule et les poids sont inchangés ; seuls les **comptages de preuves**
changent, ce qui est exactement l'objectif.

**Re-baseline explicite** : golden re-gelés (diff documenté ci-dessus :
retraits de FP, champs `kind`/`section`/`skill` ajoutés, corrections
formation) ; nouveau baseline `eval/baseline/h1_4_baseline.json`,
`h1_2`/`h1_1` conservés. Aucune autre clé des golden ne change sans cette cause.

## 6. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` ai-service | **95 passed** (50 existants sans régression + 45 nouveaux `test_skill_reliability.py`) | VERIFIED |
| `pytest eval` | **28 passed** (27 + 1 agrégat par catégorie) | VERIFIED |
| `--check-golden` après re-gel | **OK (20 items)** ; déterminisme 60/60 au run complet | VERIFIED |
| Backend `tsc --noEmit` | exit 0 | VERIFIED |
| Backend tests ciblés (applications, phase10, ai.integration) | **27 passed** | VERIFIED |
| Formule inchangée | `git diff` vide sur `config.py` et sur les lignes `WEIGHTS`/`raw_score`/`final_score` du scorer | VERIFIED |
| Sonde avant/après | matrice rejouée : négations `high`→`None`, React Native/Node-RED bloqués, formation terminée 25→100, `planned` 100→unverified | VERIFIED |

Couverture ajoutée : 20 cas de négation FR/EN (dont listes, clause `but/mais`,
négation puis preuve positive), 9 cas de frontières, 7 cas de formation
(terminée/en cours EN-FR/planned EN-FR/sonde corpus), preuve par nature de
section (expérience/projet/déclaré/résumé), mention incidente en section
faible → `unverified` (jamais « absent »).

## 7. Fichiers modifiés (liste exacte)

**Code métier**

| Fichier | Changement |
|---|---|
| `ai-service/analyzer/matcher.py` | négations, patterns react/node/c++/c#, natures de preuve, statut ligne formation, `skill_is_explicitly_negated` |
| `ai-service/analyzer/schemas.py` | `SkillMatch.kind/section`, `EvidenceItem.skill/kind` (additif) |
| `ai-service/scorer.py` | unpacking preuves, gate fallback si nié, formation proximité/`planned` |
| `ai-service/tests/test_skill_reliability.py` | nouveau : 45 tests |
| `backend/src/routes/applications.ts` | zod additif `.optional()` (`kind`/`section`/`skill`) |

**Harnais et références**

| Fichier | Changement |
|---|---|
| `eval/metrics.py` | `skill_outcomes_by_truth` |
| `eval/harness.py` | agrégat `skills_by_truth`, impression, note de re-baseline |
| `eval/tests/test_metrics.py` | +1 test d'agrégat par catégorie (test existant sur les colonnes réparé et conservé) |
| `eval/golden/*` (21 fichiers) | re-gel justifié (§5) |
| `eval/baseline/h1_4_baseline.json` | nouveau baseline de référence courant |

**Documentation** : ce rapport, `docs/AI_PROJECT_STATE.md`, `eval/README.md`.

Non touchés : `ai-service/config.py`, `analyzer/extractor.py`,
`analyzer/normalizer.py`, `data/skills.json`, tout le frontend, tout Prisma.

## 8. Limites restantes

1. Négations hors formes couvertes : double négation, ironie, négation en fin de
   phrase longue (> 48 caractères après l'indice), tableaux de compétences
   niées, listes avec puces séparées par lignes — non détectées (retour au
   comportement précédent pour ces formes, pas de faux négatif nouveau).
2. La proximité formation vaut pour la ligne du diplôme ± 1 ligne ; un statut
   exprimé plus loin (« … (en cours) » en note éloignée) serait manqué et la
   formation alors créditée à tort comme terminée.
3. `Node` seul → node.js reste un choix d'alias de la taxonomie (documenté et
   testé), pas une frontière stricte.
4. Confiance/nature = heuristiques de section ; un CV sans sections explicites
   retombe en `declared` (conservateur, assumé).
5. Corpus toujours 100 % synthétique : précision 1,0 **sur ce corpus** ne vaut
   pas preuve sur CV réels.

**STOP — H1.5 (injection FR), H1.3 et H1.6 ne sont pas lancées. Autorisation
explicite requise pour toute suite.**
