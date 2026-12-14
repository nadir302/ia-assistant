# H2 — Scoring and Calibration : plan d'analyse (étape d'analyse uniquement)

| Champ | Valeur |
|---|---|
| Phase | **H2 — Scoring and Calibration (analyse)** |
| Date | 2026-12-14 |
| Autorisation | « demarer le h2 » (lancement de l'analyse ; **aucune option de formule approuvée à ce stade**) |
| Référence | `d2e33ae` (procédure Render), baseline `h1_6_baseline.json` |
| Code modifié | **Aucun** (ce document + état du projet) |
| Bloqueurs hérités | Auth Backend→AI déployée **UNVERIFIED** (§6 du diagnostic) ; aucun CV réel validé ; AI déployé = code pré-H1 — tout travail H2 reste **local, sur branche, non déployé** |

> Principe maintenu : l'IA fournit une aide à l'analyse uniquement ; aucune
> décision automatique d'acceptation, de rejet ou de classement.

---

## 1. Formule actuelle (rappel mesuré, `config.py` + `scorer.py:320-335`)

```text
score = clamp(round(
    0.60 × required_skills + 0.25 × experience + 0.15 × education
    + min(5, preferred_matched × 1)
), 0, 100)
```

Composante non vérifiée = `null` dans le breakdown, **0 point** dans la somme
(pas de renormalisation). `required_skills` vide → composante **100**.
Chaque compétence requise matchée vaut `100/n` dans sa composante ;
les `partial` (voisins) valent **0**.

## 2. Problèmes mesurés (sondes rejouées à cette étape + corpus 200 gelé)

| # | Problème | Preuve |
|---|---|---|
| I1 | **0/0 cadeau** : aucune compétence requise → composante 100 ; score 60 sans aucun contenu pertinent | sonde : job sans requis/préférés/exp/éducation → **60** (`100/null/null`) ; +éducation matchée → **75** ; préférées matchées seules → **62** |
| I2 | **Null silencieux** : une composante non vérifiée plafonne le score sans trace dans le nombre — 63/200 items plafonnés à 75 (expérience `null`), 4 à 85, 1 à 60 (simulation sur baseline gelé) | breakdowns du corpus : 132 complets, 63 sans expérience, 4 sans formation, 1 sans les deux |
| I3 | **Score et couverture confondus** : un 75 « expérience non vérifiée » est indistinguable d'un 75 « tout vérifié à 75 % » dans le seul entier | sondes : requis+éducation parfaits sans expérience vérifiée → 75, identique à un profil uniformément moyen |
| I4 | **Partials à 0 point** : une compétence voisine evidencée ne rapporte rien (14 items du corpus ont des partials) | sonde Vue-pour-React → 0 ; `partial_on_absent = 14` en H1.6 |
| I5 | **Planchers de composantes** : formation générique partielle = 50 (≈7,5 pts) — les decoys sains démarrent à 8 ; éducation matchée seule = 15 | corpus : decoys {0, 4, 8, 15, 32} ; sondes « requis manqué + éducation » → 15 |
| I6 | **Expérience non détectée = expérience absente** dans le score : formats fragmentés/garblés (§4 du rapport externe) perdent jusqu'à 25 points pleins sans distinction avec « aucune expérience » | 6 items H1.6 (fragmentés/garblés/format) + 63 plafonds expérience |
| I7 | **Bonus préféré opaque** : +1/compétence préférée, cap +5, ajouté après pondération (peut porter 98→100) | lecture `scorer.py` ; non isolable depuis le breakdown gelé |

Non-couverture actuelle : le corpus 200 ne contient **aucun job sans
compétences requises** — I1 n'y est donc pas mesuré, seulement sondé.

## 3. Options par problème (à trancher par l'opérateur)

### I1 — Cas 0/0
- **A. Composante `null`** quand aucune compétence requise n'est spécifiée
  (sémantique « non applicable »), sans renormalisation : la sonde 0/0 passe
  de 60 → **0** ; 0/0+éducation 75 → **15**.
- **B. Composante `null` + renormalisation** sur les composantes applicables :
  0/0+éducation → **100** (éducation seule) ; cas sans aucune composante
  applicable → score 0 avec couverture 0.
- **C. Statu quo** (100) — déconseillé au vu de la sonde.

### I2/I3 — Null et couverture
- **A. Reporting additif d'abord** : ajouter `score_coverage` (fraction du
  poids total effectivement vérifié) et un motif par composante
  (`specified_verified` / `specified_unverified` / `unspecified`), **sans
  changer le score**. Impact corpus nul sur les scores ; lecture du 75 enfin
  possible. (Recommandé en première sous-phase : réversible, mesurable.)
- **B. Renormalisation** en plus du reporting : **67/200 items** changeraient
  (simulation hors bonus, cf. §4), delta moyen +1,9, max +25. Change le sens
  du score (« qualité du vérifié » plutôt que « match global ») — décision
  produit, pas seulement technique.

### I4 — Crédit partiel
- **A. 0 (statu quo)**. **B. Crédit 50 %** de la part de la compétence :
  14 items du corpus affectés, +6,3 pts moyens sur ceux-ci (simulation).
  **C. Crédit plafonné** (ex. composante partials ≤ 20 % de la composante).

### I5/I6 — Valeurs de composantes (formation partielle 50/25, expérience)
- À calibrer **avec** le protocole CV réels (§7 du rapport externe) plutôt
  qu'en aveugle sur synthétique : propositions chiffrées seulement après
  ce premier échantillon. Aucune valeur ne change en H2.1.

### I7 — Bonus préféré
- Conserver / intégrer au numérateur (pondération) / supprimer : impact
  borné (±5) mais non mesurable depuis le breakdown gelé — à instrumenter
  (reporting du bonus) avant décision.

## 4. Simulations hors-code réalisées (sur le baseline gelé `h1_6`)

- **Renormalisation** (option I2-B) : 67/200 items changent, delta moyen
  +1,88, min 0, max +25 ; 14 items à +10 ou plus. Limite : le bonus préféré
  n'est pas dans le breakdown gelé — simulation hors bonus, à refaire dans le
  moteur si l'option est retenue.
- **Crédit partiel 50 %** (I4-B) : 14 items affectés, +6,3 pts moyens.
- **I1-A/B** : aucun impact sur le corpus 200 (aucun job 0/0) — à mesurer par
  un jeu de sondes scoring dédié (nouveau fichier dans `eval/`, sans toucher
  au corpus de référence).

## 5. Sous-phases proposées (chacune sur autorisation distincte)

| Sous-phase | Contenu | Impact score |
|---|---|---|
| **H2.1a** | Reporting additif : `score_coverage` + motifs de composantes (schéma additif, zod `.optional()` côté backend le moment venu) | **aucun** |
| **H2.1b** | Sémantique 0/0 (option A ou B, décision opérateur) + renormalisation éventuelle | fort sur les cas bornés |
| **H2.2** | Crédit partiel + bonus préféré (après instrumentation) | modéré, borné |
| **H2.3** | Calibration formation/expérience — **conditionnée** au protocole CV réels | à définir avec données réelles |

Chaque sous-phase : analyse → implémentation → vérification avant/après sur
corpus 200 + sondes scoring → golden justifiés → rapport → STOP.

## 6. Décisions demandées à l'opérateur

- **D1** — I1 : option A (`null` sans renormalisation) ou B (`null` +
  renormalisation) ?
- **D2** — I2/I3 : reporting additif seul en H2.1a, renormalisation seulement
  ensuite (recommandé) — ou renormalisation directe en H2.1b ?
- **D3** — I4 : crédit partiel 0 / 50 % / plafonné ?
- **D4** — I7 : conserver le bonus préféré tel quel en attendant
  l'instrumentation, ou l'intégrer dès H2.2 ?
- **D5** — Confirmer que tout travail H2 reste **local sur branche** tant que
  l'authentification déployée n'est pas rétablie et qu'aucun déploiement
  n'est autorisé ?

## 7. Limites de cette analyse

- Simulations hors bonus préféré (non séparable du breakdown gelé).
- Corpus synthétique uniquement ; le cas 0/0 n'y est couvert que par sondes.
- Aucune distribution réelle (recruteurs, ATS) pour calibrer quoi que ce soit.

**STOP — aucune modification de formule, de poids ou de seuil n'est effectuée
sans approbation explicite des options D1–D5 et autorisation de la sous-phase
H2.1a. Aucun démarrage de déploiement.**
