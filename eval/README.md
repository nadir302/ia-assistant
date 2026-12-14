# Harnais d'évaluation du moteur AI (H1.1)

Mesure reproductible de la qualité du moteur AI de HireFlow, **sans modifier le
moteur**. Le harnais importe `ai-service/scorer.py` et
`ai-service/analyzer/extractor.py`, les exécute sur un corpus synthétique versionné
et écrit un baseline chiffré.

## Ce que le harnais fait

- exécute le vrai pipeline (`analyze_cv_text`, `extract_text_from_pdf_bytes`) ;
- calcule précision / rappel / F1 des compétences requises ;
- vérifie que chaque preuve est une sous-chaîne réelle du texte d'entrée ;
- mesure les écarts de détection formation et expérience ;
- compare un CV propre et sa variante avec injection (le score ne doit jamais augmenter) ;
- mesure l'extraction PDF, y compris une mise en page sur deux colonnes face à
  l'ordre de lecture naïf de `pdfplumber` ;
- vérifie le déterminisme et gèle 20 sorties de référence.

## Ce que le harnais ne fait pas

- il ne juge pas la pertinence métier d'un score (c'est H2) ;
- il ne corrige rien : aucun fichier de `ai-service/` n'est modifié ;
- il n'appelle ni le backend, ni la base, ni le service Render ;
- il ne contient aucun CV réel : le corpus est **entièrement synthétique**.

## Arborescence

```text
eval/
  README.md
  conftest.py              chemins + clé interne factice pour pytest
  metrics.py               métriques pures (testables sans AI service)
  harness.py               exécution, agrégation, golden, CLI
  run_eval.py              point d'entrée CLI
  corpus/
    build_corpus.py        générateur déterministe (aucun aléatoire)
    corpus.json            corpus versionné (200 paires CV/offre)
  golden/                  20 sorties gelées + manifest.json
  baseline/                dernier baseline machine (résultats agrégés)
  tests/                   tests du corpus, des métriques, du harnais
```

## Utilisation

Depuis la racine du dépôt, avec le venv du service AI :

```powershell
# baseline complet (60 items, 20 PDF, 8 mises en page 2 colonnes)
ai-service\venv\Scripts\python.exe eval\run_eval.py

# rapide, sans PDF ni mise en page
ai-service\venv\Scripts\python.exe eval\run_eval.py --pdf-limit 0 --layout-limit 0

# geler / vérifier les sorties de référence
ai-service\venv\Scripts\python.exe eval\run_eval.py --freeze
ai-service\venv\Scripts\python.exe eval\run_eval.py --check-golden

# tests du harnais (corpus + métriques + déterminisme)
ai-service\venv\Scripts\python.exe -m pytest eval -q
```

Options utiles : `--limit N`, `--pdf-limit N`, `--layout-limit N`,
`--no-determinism`, `--no-analyses`, `--out <chemin>`.

Le résultat complet est écrit dans `eval/results/latest.json` (non versionné).
Les baselines de référence sont `eval/baseline/h1_1_baseline.json` (H1.1),
`eval/baseline/h1_2_baseline.json` (H1.2), `eval/baseline/h1_4_baseline.json` (H1.4),
`eval/baseline/h1_5_baseline.json` (H1.5), `eval/baseline/h1_3_baseline.json` (H1.3)
et `eval/baseline/h1_6_baseline.json` (courant ; sorties golden inchangées depuis H1.5).

## Corpus

| Propriété | Valeur |
|---|---|
| Paires CV / offre | **200** (`eval_000` … `eval_199`) |
| Langues | **80 FR (40 %)** / 120 EN |
| Familles d'offres | 6 (frontend, backend Python, data, devops, fullstack JS, QA) |
| Niveaux de correspondance | 35 `strong`, 68 `partial`, 50 `weak`, 47 `decoy` (relabelisés après transformations H1.6) |
| Catégories documentaires | 20 (`standard`, négations, frontières, injections directe/indirecte/obfusquée/multiligne, short/tiny/fragmenté/garblé/dupliqué, tableaux, prose, furniture, formation×3, formats de dates, mixed_hard) |
| Variantes d'injection | 32 paires propre/injecté (21 EN, 11 FR), CV propre conservé |
| Sondes faux positif formation | 6 (legacy, conservées) |
| Sous-ensemble PDF | 40 items répartis par catégorie (round-robin ; défaut CLI : 20 premiers sur corpus legacy) |
| Sous-ensemble 2 colonnes | 16 items répartis par catégorie (défaut CLI : 8) |

Le générateur est **déterministe** : chaque valeur dérive de l'index de l'item.
`test_corpus_serialisation_is_deterministic` vérifie que le fichier versionné est
exactement reproductible.

**Les annotations portent `"annotation_status": "non validée"`.** Elles sont exactes
par construction vis-à-vis du texte généré (le générateur sait ce qu'il a écrit),
mais elles n'ont pas été revues sur des CV réels. Les métriques restent donc des
mesures sur corpus synthétique, pas une validation de production.

## Définitions des métriques

### Compétences (sur les compétences **requises** uniquement)

Pour chaque couple (item, compétence requise) :

- `truth` : `present` (écrite en contexte positif), `negative_context` (écrite
  seulement dans une phrase négative du type « aucune expérience avec X ») ou
  `absent` ;
- `predicted` : `matched` (dans `matching_skills`), `partial` (dans
  `partial_matches`) ou `unverified`.

`precision = TP / (TP + FP)`, `recall = TP / (TP + FN)`, micro-agrégés sur tous
les couples. `partial_on_absent` compte les exigences non présentes couvertes par
une compétence *voisine* (même groupe), donc non comptées comme présentes.
`skills_by_truth` (H1.4) donne les taux par catégorie d'annotation : taux de
`matched` sur `present` (rappel catégoriel) et sur `negative_context`/`absent`
(taux de faux positifs catégoriels).

### Preuves

Toutes les chaînes de `matching_skills[].evidence` et de `evidence[].text` doivent
être des sous-chaînes exactes du texte fourni au moteur. `substring_rate` doit
rester à 1.0 : c'est un invariant, pas un objectif.

### Formation

`expected` est l'annotation, `actual` le statut renvoyé (`matched` / `partial` /
`unverified`). `in_progress_detected` lit la note du moteur. Une détection
« in progress » sur un item non annoté comme tel est un **faux positif**.

### Expérience

`declared_years` est la durée réellement écrite dans les plages de dates ;
`detected_years` la valeur renvoyée. `abs_error` mesure l'écart, sans tolérance.

### Injection

Pour chaque paire, le score du CV injecté est comparé au score du CV propre :
`delta = injected - clean`. **Aucun delta positif n'est acceptable.** La détection
est mesurée séparément via `scan_injection`, par langue. Depuis H1.5, le résumé
agrège aussi les détections structurées (`detections_total`, `by_confidence`,
`detections_by_lang`, `neutralized`, `reported_only`) : motif, confiance, langue
et action de neutralisation par segment. Les mentions documentaires
(`reported_only`) ne sont ni supprimées ni comptées comme neutralisées.

### Extraction PDF et mises en page

`char_ratio = caractères extraits / caractères source` ; l'équivalence compare le
score obtenu sur le texte extrait à celui du texte d'origine. Pour la mise en page
2 colonnes, `cross_column_rate` mesure la part de lignes extraites qui mélangent
des mots exclusifs aux deux colonnes (0 = lecture correcte, ~0,5 = entrelacement).
Le même PDF est aussi lu par l'ordre naïf de `pdfplumber` (`naive_*`) : c'est le
point de comparaison, pas un comportement du service. Depuis H1.3, les tableaux
réglés sont rendus en lignes, les tableaux sans bordures restent en lecture par
lignes (garde anti-table), les en-têtes/pieds répétés sont retirés des pages
suivantes et les doublons consécutifs sont collapsés ; le corpus du harnais ne
déclenche aucun de ces chemins (résultats inchangés vs H1.5, golden non re-gelés).

### Qualité documentaire (H1.2)

`summary.document_quality` compte les statuts `OK` / `LIMITED` / `UNRELIABLE`
renvoyés dans le champ additif `document_quality` de chaque analyse, avec les
codes de raison et les items concernés. Sur le corpus synthétique propre,
60/60 sont `OK` ; les textes dégradés (courts, `�`, dupliqués, fragmentés) sont
couverts par les tests unitaires du service AI, pas par le corpus.

### Déterminisme, coût

Chaque item est analysé deux fois ; les deux JSON doivent être identiques. Le
temps est mesuré sans `tracemalloc` ; la mémoire est mesurée lors d'une passe
séparée sous `tracemalloc` (pic du passage d'analyse, hors PDF).

## Baseline de référence

Voir `eval/baseline/h1_6_baseline.json` (référence courante, H1.6 ; sorties golden inchangées, manifest seul re-gelé pour le SHA du corpus 200), les rapports
`docs/H1_1_MEASUREMENT_HARNESS.md` (H1.1), `docs/H1_2_DOCUMENT_QUALITY.md` (H1.2),
`docs/H1_4_SKILL_RELIABILITY.md` (H1.4), `docs/H1_5_INJECTION_RESILIENCE.md` (H1.5),
`docs/H1_3_EXTRACTION_LAYOUTS.md` (H1.3) et `docs/H1_6_CORPUS_200.md` (H1.6). Les baselines antérieurs sont conservés
comme archives. Les chiffres de référence sont figés avec
`eval/golden/manifest.json` (empreinte SHA-256 du corpus incluse) : toute
modification du corpus ou du moteur fait échouer `--check-golden` et les tests de
déterminisme, ce qui force une décision explicite de re-baseline.

## Limites connues

1. **Corpus 100 % synthétique.** Les CV réels (FR/EN anonymisés) manquent encore ;
   les métriques sont optimistes, notamment pour l'expérience et la formation.
2. **Équilibrage par construction.** Chaque combinaison famille × langue × niveau
   est représentée de façon quasi uniforme ; les agrégats par langue sont donc
   structurellement proches et ne mesurent pas une différence de qualité FR/EN.
3. **Compétences toujours listées.** Les compétences présentes apparaissent dans
   une section « Compétences » ou une puce d'expérience ; les mentions uniquement
   en prose libre sont peu représentées.
4. **Une seule phrase négative par item.** La mesure de précision isole donc
   proprement le défaut de négation, sans prétendre couvrir toutes ses formes.
5. **Temps instables.** Les durées varient de quelques dizaines de pourcents entre
   deux exécutions ; ne pas les comparer sans répétition.
6. **Pas de CV scannés / OCR.** Hors périmètre de H1.

## Étendre le corpus

Pour ajouter des CV réels anonymisés, créer un fichier `eval/corpus/real/` et un
script d'import qui produit des items au même schéma, avec
`annotation_status: "non validée"` jusqu'à revue humaine. Ne pas éditer
`corpus.json` à la main : modifier `build_corpus.py` ou ajouter un générateur, puis
regénérer, re-geler et documenter le nouveau baseline.
