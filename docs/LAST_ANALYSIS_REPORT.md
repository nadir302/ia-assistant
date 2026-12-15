# Rapport — Dernière analyse affichée dans l'application

Date : 2026-12-15. Source : copie du panneau recruteur fournie par
l'opérateur (analyse de production, poste de technicien de maintenance
industrielle, CV français). Aucune base de données n'a été consultée et
aucune donnée personnelle n'est reproduite ci-dessous au-delà des
catégories fonctionnelles (rôles désignés par période uniquement).

## 1. Identification de l'analyse

| Champ | Valeur observée |
|---|---|
| Score affiché | **23 / 100** (séparateur «/») |
| Versions | analyse v1.0 · scoring v2.0 |
| Langue CV détectée | fr |
| Qualité documentaire | non affichée dans la copie (section tronquée) |
| Composantes | compétences requises : non spécifiées · expérience : 33/100 · formation : 100/100 · bonus préféré : absent de la copie |

## 2. Vérification arithmétique du score

- Compétences requises : **0 exigence spécifiée** dans l'offre → composante
  `null` (décision D1) → contribution **0 × 0,60 = 0**, sans renormalisation (D2).
- Expérience : 33 × 0,25 = **8,25**
- Formation : 100 × 0,15 = **15**
- Total : 8,25 + 15 = 23,25 → arrondi **23** ✓ **arithmétiquement exact.**

Le 23/100 est donc le produit correct de la formule approuvée appliquée
aux composantes telles que le moteur les a évaluées — les défauts ci-dessous
concernent la **validité des composantes** (surtout formation), pas le calcul.

## 3. Points conformes (vérifiés sur la copie)

- Statuts : `NOT_APPLICABLE` (compétences non spécifiées, sans lacune ni
  question générée), `PARTIAL_MATCH` (expérience), `MATCH` (formation au
  sens moteur) — vocabulaire unifié respecté.
- Expérience pertinente isolée à **~1 an** (rôle freelance 2023-2024) malgré
  des rôles plus anciens non liés, explicitement listés comme tels.
- Preuves citées avec section et **page 1**, extraits exacts.
- Question d'entretien générée depuis la vraie lacune (durée pertinente).
- Aucune décision automatique : mention « Decision support only » présente.

## 4. Défauts observés (par sévérité)

### D1 — Formation « confirmée » sur un titre de poste, pas un diplôme (sévérité haute)

L'évidence de formation affichée est un **intitulé de poste** (« TECHNICIEN
DE MAINTENANCE INDUSTRIELLE »), pas un diplôme. Cause code probable :
`extract_education_evidence` (`matcher.py:1432`) retombe sur des mots-clés
génériques présents dans l'exigence (« industrial », « maintenance »…)
quand aucun niveau de diplôme explicite (licence/master/…) n'est dans
l'exigence (`matcher.py:1457-1458`) ; ces mots existent dans les titres de
poste du CV. **Impact** : la composante formation vaut 100 (≈ +15 points)
sans qu'aucun diplôme ne soit établi dans l'évidence citée. Si cette
preuve était rejetée, la composante passerait vraisemblablement à
`null`/non vérifiée et le score à **≈ 8/100** (8,25 arrondi) — estimation
connue, non mesurée.

### D2 — Rôles fusionnés dans l'affichage structuré (sévérité moyenne)

La section « Professional experience by role » n'affiche qu'**un seul rôle**
(2026, « 2 yrs ») dont les responsabilités contiennent deux autres postes
complets (2023-2024 et 2020-2022), avec une plage incohérente affichée
(2015–2026). Cause code **vérifiée par lecture** : le découpage de blocs
dans `extract_professional_roles` ne démarre un nouveau rôle que si la
ligne contient une plage **d'années** (`_DATE_RANGE_RE`, `matcher.py:1428-1433`) ;
les en-têtes en format **mois** (« Jan 2026 – Avr 2026 », « Fév 2020 –
Fév 2022 ») ne déclenchent pas la séparation alors que le moteur
d'expérience, lui, reconnaît les plages mensuelles. Conséquence : les
deux sections de la même page se contredisent (l'analyse d'expérience
scinde correctement les rôles ; l'affichage structuré non).

### D3 — Domaines tous « strong » (sévérité moyenne)

Six domaines affichés « strong » dont Cybersecurity, IT Support,
Mechanical Engineering et Electronics pour un technicien de maintenance.
Cause code : dans `candidate_domains` (`domains.py`), tout domaine touché
par un rôle reçoit la force « strong » quelle que soit l'intensité du
signal (un mot-context « sécurité » dans les procédures suffit pour
Cybersecurity). L'alignement principal (Industrial Maintenance) reste
juste, mais la force affichée survend les domaines secondaires.

### D4 — « Confidence: HIGH · Coverage: 100 % » trompeur (sévérité faible/moyenne)

La couverture de 100 % et la confiance HIGH sont exactes **au sens des
composantes applicables** (expérience + formation mesurées, compétences
exclues du dénominateur car non spécifiées — règles D1/D2). Affichés sans
qualification à côté d'un score de 23, ils induisent en erreur.

### D5 — Détails (sévérité faible)

Extraits tronqués en pleine phrase dans les responsabilités liées ;
« Limitations: None noted » alors qu'une lacune d'expérience existe (elle
est dans « Gaps to verify », ce qui est cohérent, mais la formulation
prête à confusion).

## 5. Ce que cette analyse ne permet pas de conclure

- La copie fournie est **partielle** (sections langues/certifications/
  projets/achievements non visibles) : rien ne peut être affirmé sur ces
  extractions pour ce CV.
- Aucune vérification en base n'a été faite (analyse stockée non lue) :
  ce rapport porte sur **l'affichage**, pas sur la persistance.
- Les causes D1/D3/D4 sont établies par lecture de code ; D2 est établie
  par lecture de code + motif visible ; aucune n'a été reproduite sur le
  document réel (protocole : pas de lecture du CV pour diagnostic).

## 6. Recommandations (non appliquées — en attente d'accord)

1. **Éducation** : exiger que la preuve provienne d'une section formation
   (ou d'un mot-clé diplôme explicite) avant tout `MATCH` ; les mots
   génériques de l'exigence seuls ne suffisent pas. Test de régression :
   titre de poste contenant les mots de l'exigence ≠ diplôme.
2. **Découpage des rôles** : utiliser les mêmes plages de dates (année +
   mois) dans `starts_new` que dans `detect_years_of_experience` ; test
   avec en-têtes en format mois.
3. **Domaines** : seuils de force par score accumulé (ex. strong seulement
   si titre de rôle ou score ≥ seuil), sinon moderate/weak.
4. **Affichage confiance/couverture** : qualifier systématiquement
   « hors composantes non spécifiées » quand une composante est
   NOT_APPLICABLE.

Chaque correctif doit être livré avec fixture synthétique rouge→vert,
re-mesure du corpus 200 et justification golden, comme les passes précédentes.

---

## Correction outcome (V2 operational correction, 2026-12-15)

Les 4 défauts ci-dessus ont été corrigés, testés (rouge→vert) et re-mesurés.
Reproduction de départ : le CV réel déposé (`cv_001.pdf`, SHA-256 tronqué
`812CF4B4…`, annotation `A06DFE38…`) ré-analysé localement avec l'offre
reconstituée d'après le panneau (compétences requises : aucune ;
expérience « Mid » ; éducation « Technical diploma in Industrial
Maintenance or equivalent ») a reproduit le score production **23/100**
avec le titre d'offre en anglais ; les défauts D2/D3/D4 y étaient présents
à l'identique. Baseline commitée : `ebff42a`.

| Mesure | Avant (reproduit) | Après correction |
|---|---|---|
| Score final (même entrée) | 23/100 | **23/100** (inchangé : la preuve éducation provient désormais de la section éducation du CV, qui contient bien un diplôme) |
| Éducation | MATCH 100, évidence = ligne de titre | MATCH 100, **évidence sourcée section éducation** ; un titre seul ne produit plus jamais un MATCH (test dédié) |
| Expérience | partielle, 1,0 an pertinent (score 33) | inchangée (33) — le scoring n'a pas bougé |
| Rôles extraits | 1 bloc fusionné (2015–2026) | **4 rôles séparés** (2026 ; 2023–2024 ; Alfa sans dates détectables → `insufficient_info` ; 2015) : les en-têtes en format mois déclenchent la séparation |
| Domaines STRONG | 6 (dont Cybersecurity) | **1** (Industrial Maintenance) ; Electrical/Mechanical → moderate ; Cybersecurity/Electronics/IT Support → weak (seuils explicites : strong = expérience scorée ≥5 ou ≥6 multi-sources) |
| Couverture applicable | 1,0 (implicite) | 1,0 — désormais accompagnée de `applicable_components=[experience, education]` |
| Applicabilité totale | non affichée | `not_applicable_components=[required_skills]` explicite |
| Confiance | HIGH (trompeuse) | **MEDIUM** (plafonnée dès qu'une composante est NOT_APPLICABLE) |

Non-régression corpus synthétique 200 (paramètres identiques) : métriques
strictement identiques avant/après (skills P 1,0/R 0,9831, éducation
200/200, expérience 139/141 MAE 0,004, preuves 1113/1113, déterminisme
200/200, score moyen 53,03). Golden re-gelés avec justification au manifest
(score/breakdown du premier-20 identiques). Suites : AI 236 passed
(+18 tests V2), eval 38 passed, backend 238 passed + tsc 0, frontend
tsc 0 + 4 tests + build OK. Formule, poids, bonus, null 0/0, garde
zéro-poids et config historique : inchangés (prouvés par tests existants
relancés). Reste non résolu : les dates du rôle Alfa sont absentes du
texte extrait de son bloc (mise en page) — affichées inconnues plutôt
qu'inventées.
