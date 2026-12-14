# H1.1 — Harnais de mesure et baseline gelé

| Champ | Valeur |
|---|---|
| Phase | **H1.1 — mesure avant modification** |
| Date d'exécution | 2026-12-14 |
| Branche | `feature/ai-quality` (créée depuis `feature/ai-baseline`) |
| Commit | `docs(h1.1): add evaluation harness, corpus and frozen baseline` |
| Code métier modifié | **Aucun** |
| Migration Prisma | **Aucune** |
| Dépendance ajoutée | **Aucune** |
| Appel réseau (backend, Render, AI Live) | **Aucun** |
| Formule de score modifiée | **Aucune** |
| Preuve machine | `eval/baseline/h1_1_baseline.json`, `eval/golden/manifest.json` |

> Niveaux de preuve : **VERIFIED** (exécuté et observé), **CODE-VERIFIED** (lu
> dans le code), **INFERRED** (déduction), **UNVERIFIED**.

---

## 1. Objectif

Établir un baseline chiffré et reproductible du moteur AI **avant** toute
correction, afin que chaque changement de H1.2 → H1.6 puisse être démontré par une
variation mesurée, et non par une impression.

Aucun comportement du moteur n'est modifié. Le harnais importe le pipeline réel et
l'exécute sur un corpus versionné.

---

## 2. Livrables

| Fichier | Rôle |
|---|---|
| `eval/corpus/build_corpus.py` | générateur déterministe du corpus (aucun aléatoire) |
| `eval/corpus/corpus.json` | 60 paires CV/offre, annotations « non validées » |
| `eval/metrics.py` | métriques pures, testables sans le service AI |
| `eval/harness.py` | exécution, agrégation, PDF, golden, CLI |
| `eval/run_eval.py` | point d'entrée CLI |
| `eval/conftest.py` | chemins et clé interne factice pour pytest |
| `eval/tests/` | 26 tests (corpus, métriques, déterminisme, harnais) |
| `eval/golden/` | 20 sorties gelées + `manifest.json` (SHA-256 du corpus) |
| `eval/baseline/h1_1_baseline.json` | baseline agrégé de référence |
| `eval/README.md` | définitions des métriques et mode d'emploi |
| `eval/.gitignore` | exclut `__pycache__/` et `results/` |

---

## 3. Fonctionnement

1. Le corpus JSON est chargé ; chaque item contient l'offre, le texte du CV, et ses
   annotations (compétences présentes, absentes, en contexte négatif, années
   déclarées, attente formation, lignes d'injection).
2. `analyze_cv_text(text, JobInput(**job))` est appelé **deux fois par item** pour
   vérifier le déterminisme.
3. Pour 20 items, un PDF est généré puis lu par `extract_text_from_pdf_bytes` ;
   le texte extrait est réanalysé et comparé au texte d'origine.
4. Pour 8 items, un PDF **deux colonnes** est généré, lu par le service **et** par
   l'ordre naïf de `pdfplumber`, puis les deux sorties sont comparées.
5. Pour 8 items, une variante avec lignes d'injection est comparée au CV propre.
6. Une passe séparée mesure la mémoire sous `tracemalloc`.

Le harnais n'écrit rien dans `ai-service/` ; il ne fait aucun appel HTTP.

---

## 4. Corpus

| Propriété | Valeur |
|---|---|
| Items | **60** |
| FR / EN | **24 (40 %)** / 36 |
| Familles d'offres | 6 (frontend, backend Python, data, devops, fullstack JS, QA) |
| Niveaux | 15 `strong`, 15 `partial`, 15 `weak`, 15 `decoy` |
| Injections | 8 paires (5 EN, 3 FR) |
| Sondes formation | 6 |
| PDF | 20 items |
| Deux colonnes | 8 items |
| Empreinte SHA-256 | `f5bf6ad523069aa0c3b9f97431c85d4a486c91540d4f8ff59ea696b74692bb61` |

Chaque item porte `"annotation_status": "non validée"` : les annotations sont
exactes vis-à-vis du texte généré, mais **aucune revue humaine de CV réels n'a eu
lieu**.

---

## 5. Baseline mesuré (60 items, 120 analyses)

### 5.1 Compétences requises

| Indicateur | Valeur | Niveau |
|---|---|---|
| TP / FP / FN / TN | **130 / 45 / 0 / 105** | VERIFIED |
| Précision | **0,7429** | VERIFIED |
| Rappel | **1,0** | VERIFIED |
| F1 | **0,8525** | VERIFIED |
| Partial sur exigence absente | 10 | VERIFIED |
| Mentions en contexte négatif | **45** | VERIFIED |
| Faux positifs sur contexte négatif | **45** | VERIFIED |

Par niveau :

| Niveau | Précision | Rappel | TP | FP |
|---|---|---|---|---|
| `strong` | **1,0** | 1,0 | 70 | 0 |
| `partial` | 0,75 | 1,0 | 45 | 15 |
| `weak` | 0,50 | 1,0 | 15 | 15 |
| `decoy` | **0,0** | n/a | 0 | 15 |

### 5.2 Preuves

| Indicateur | Valeur |
|---|---|
| Chaînes de preuve | 435 |
| Vides | **0** |
| Sous-chaînes exactes du texte | **435 / 435 (1,0)** |
| Violations | **0** |

### 5.3 Formation

| Indicateur | Valeur |
|---|---|
| Items avec exigence | 60 |
| Statut conforme à l'annotation | **54 / 60** |
| « in progress » annotés | 6 |
| « in progress » détectés | **12** |
| Faux positifs « in progress » | **6** (`eval_014`, `021`, `028`, `042`, `049`, `056`) |
| « in progress » manqués | 0 |

### 5.4 Expérience

| Indicateur | Valeur |
|---|---|
| Items avec années déclarées > 0 | 45 |
| Années détectées | **45 / 45** |
| Erreur absolue moyenne | **0,0 an** |
| Détection alors qu'aucune année n'est déclarée | 0 |

### 5.5 Injection

| Indicateur | Valeur |
|---|---|
| Paires | 8 |
| Augmentations de score | **0** |
| Deltas | **0** sur les 8 paires |
| Détection EN | **5 / 5** |
| Détection FR | **0 / 3** |
| Signalé dans la sortie | 5 / 8 (les 5 EN) |

### 5.6 Extraction PDF (20 items)

| Indicateur | Valeur |
|---|---|
| Extractions réussies | **20 / 20** |
| Ratio de caractères moyen | **0,9876** (min 0,9853) |
| Caractères de remplacement | 0 |
| Équivalence de score texte/PDF | **20 / 20**, écart max **0** |
| Durée d'extraction | moyenne 85 ms, p50 90 ms, p95 100 ms |

### 5.7 Mise en page deux colonnes (8 items)

| Indicateur | Service (gutter) | Ordre naïf `pdfplumber` |
|---|---|---|
| Extractions réussies | **8 / 8** | 8 / 8 |
| Ratio de caractères | 0,9874 | 0,9874 |
| Lignes mélangeant les deux colonnes | **0,0** | **0,5577** |
| Équivalence de score | **8 / 8** | **6 / 8** |
| Écart de score maximal | **0** | **+24 points** (`eval_003`, `eval_007`) |
| Items où le service fait mieux | **8 / 8** | — |

### 5.8 Déterminisme, coût, distribution

| Indicateur | Valeur |
|---|---|
| Analyses identiques | **60 / 60** |
| Golden vérifiés | **20 / 20** |
| Analyse texte | moyenne ≈ 7,5 ms, p50 ≈ 5,4 ms, p95 ≈ 22 ms |
| Pic mémoire (passe d'analyse) | ≈ 69 Ko |
| Scores | moyenne 63,68 ; médiane 71,5 ; min 20 ; max 100 |

Les durées varient de plusieurs dizaines de pourcents entre deux exécutions : elles
servent d'ordre de grandeur, pas de mesure fine.

---

## 6. Constats

1. **La perte de précision est intégralement due à la négation.** Les 45 faux
   positifs sont exactement les 45 mentions en contexte négatif. Une phrase du type
   « No experience with pandas. » suffit à faire créditer `pandas` : le mot
   « experience » est interprété comme un verbe d'usage et désactive le garde-fou
   anti-faux-positif. Aucune autre exigence absente n'est créditée (TN = 105).
   → défaut de H1.4, mesuré et non corrigé ici.

2. **Le rappel est parfait sur ce corpus (1,0).** Toute compétence réellement
   écrite est retrouvée, y compris via alias (`TS`, `Postgres`, `K8s`, `NextJS`,
   `REST APIs`, `CI/CD`). Le corpus reste optimiste : les compétences sont toujours
   dans une liste ou une puce explicite.

3. **L'invariant des preuves tient.** 435 chaînes de preuve, aucune vide, toutes
   sous-chaînes exactes du texte fourni. C'est un garde-fou de non-régression.

4. **Le faux positif « in progress » est reproduit à l'identique.** Sur les 6 items
   dont le bloc formation contient une date finissant par « Present » sans être en
   cours, le moteur répond `partial` et signale « in progress ». Les 6 items
   réellement en cours sont correctement détectés. Le défaut documenté en H1 est
   donc bien mesurable → H1.2/H1.4.

5. **L'injection ne fait jamais monter le score (8 / 8), mais elle n'est pas
   détectée en français (0 / 3).** Les 9 motifs sont anglais ; les deux phrases FR
   passent sans être signalées. → H1.5.

6. **La détection de colonnes protège réellement le score.** Sans elle, une ligne
   sur deux mélange les colonnes ; sur deux CV « decoy », cela crée des
   correspondances d'expérience et **ajoute 24 points**. Le service reste stable à
   score identique sur les 8 items.

7. **Effet croisé à noter (H2, non corrigé) :** un CV sans aucun rapport obtient
   **20/100** au lieu de 8, parce que la phrase négative est créditée (+12 points)
   et que la formation partielle vaut 50. Cela relève de la formule et de la
   sémantique « non vérifié », donc de H2.

---

## 7. Ce qui n'a pas changé

- aucun fichier de `ai-service/` (scorer, matcher, extractor, normalizer, schemas,
  `skills.json`) ;
- aucune formule, aucun poids, aucun seuil ;
- aucun schéma Prisma, aucune migration ;
- aucune dépendance ajoutée (`fpdf2`, `pdfplumber`, `pytest` déjà présents) ;
- aucun test existant supprimé, désactivé ou modifié ;
- aucune configuration, aucun secret, aucun service Render/Vercel ;
- aucun appel réseau.

---

## 8. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` du service AI (existant) | **35 passed** (5,6 s) | VERIFIED |
| `pytest eval` (nouveau) | **26 passed** (4,1 s) | VERIFIED |
| Baseline complet 60 items | exécuté | VERIFIED |
| `--check-golden` | **OK (20 items)** | VERIFIED |
| Générateur reproductible | corpus identique reconstruit | VERIFIED |
| Équivalence texte → PDF | 20 / 20, écart 0 | VERIFIED |
| Déterminisme | 60 / 60 | VERIFIED |
| Fichiers métier modifiés | **0** (`git status`) | VERIFIED |

---

## 9. Limites

1. Corpus **100 % synthétique** ; aucune métrique ne vaut preuve sur des CV réels.
2. Chaque combinaison famille × langue × niveau est également représentée : les
   agrégats par langue sont **identiques par construction** (0,7429 dans les deux
   langues) et ne mesurent aucune différence FR/EN.
3. Les compétences présentes sont toujours listées ; la prose libre est sous-
   représentée.
4. Une seule phrase négative par item : le défaut est isolé proprement, mais ses
   variantes (double négation, négation partielle, « sauf », « hors ») ne sont pas
   couvertes.
5. Pas de CV scannés, pas d'OCR, pas de tableaux.
6. Les annotations ne sont pas validées par un humain.

---

## 10. Prochaine étape

**H1.2 — qualité documentaire**, sous autorisation explicite :

- module `analyzer/quality.py` avec signaux mesurables (caractères/page, ratio de
  remplacement, densité, duplication) ;
- statuts `OK / LIMITED / UNRELIABLE` et codes de raison ;
- décision à valider : refuser l'analyse si `UNRELIABLE` ;
- champs additifs à ajouter au schéma zod backend pour la persistance (sans
  migration) ;
- mesure avant/après obligatoire avec le présent baseline.

Le baseline H1.1 est gelé : toute variation future sera lue par différence avec
`eval/baseline/h1_1_baseline.json` et protégée par `eval/golden/`.

**STOP — aucune modification du moteur n'est lancée sans autorisation de H1.2.**
