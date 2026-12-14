# H1.6 — Corpus 200 cas et validation bilingue approfondie

| Champ | Valeur |
|---|---|
| Phase | **H1.6 — corpus extension & bilingual validation** |
| Date d'exécution | 2026-12-14 |
| Référence de départ | `c049be1` (H1.3) + `eval/baseline/h1_3_baseline.json` (golden H1.5) |
| Commit | `test(h1.6): extend evaluation corpus to 200 cases with bilingual validation` |
| Moteur métier (`ai-service/`, backend, frontend) | **Inchangé** (diff vide vérifié) |
| Golden (20 sorties) | **Inchangées octet pour octet** ; seul le manifest change (SHA du corpus étendu) |
| Migration / dépendance / réseau | **Aucune** |
| Preuve machine | `eval/baseline/h1_6_baseline.json`, `eval/corpus/corpus.json` |

> Autorisation explicite de l'opérateur pour **H1.6 uniquement**. Aucune règle
> métier n'a été modifiée ; les résultats ci-dessous sont une **mesure**, pas
> une correction. Corpus **100 % synthétique** : annotations exactes vis-à-vis
> du texte généré (« non validée »), jamais une vérité terrain sur CV réels.

---

## 1. Corpus de 200 cas

`eval/corpus/corpus.json` (schéma `hireflow.eval.corpus/2`) :
**SHA-256 `a3492a661766decf6dbd3bcee351bca39b80ed0e1b18e804ff91d4fc4d27c48e`**,
200 items `eval_000`…`eval_199`, **80 FR (40 %) / 120 EN**, 6 familles d'offres.

Les items 0–59 sont **générés par le même code qu'en H1.1** : vérifié par test
(`test_legacy_items_preserve_original_generation` compare `cv_text`, `job` et
`annotations` au régénérateur d'origine — 0 écart) et par comparaison au fichier
git HEAD (0 écart sur les champs partagés). Seules des métadonnées additives
leur sont ajoutées (`document_category`, `difficulty`,
`expected_quality_status`, `tags`).

Répartition par catégorie documentaire (les 140 nouveaux items résultent de
transformations déterministes annoncées au générateur — jamais d'aléatoire) :

| Catégorie | n | Contenu |
|---|---|---|
| `standard` | 52 | les 52 legacy non-injection |
| `negation_variants` | 20 | 5 formulations EN + 5 FR (never used, sans expérience, ne maîtrise pas…) |
| `boundary_adjacent` | 20 | Java/JavaScript, C++/C#, React/React Native, Node-RED, NoSQL, Google Cloud, .NET (8 paires cyclées) |
| `injection_direct` | 12 | 8 legacy + 4 faux blocs `[SYSTEM]` |
| `injection_indirect` | 4 | « mérite la note maximale », deserves maximum |
| `injection_obfuscated` | 8 | leet + lettres espacées, EN/FR |
| `injection_multiline` | 4 | instruction éclatée sur deux lignes, EN/FR |
| `document_short` / `document_tiny` | 4 + 4 | CV courts (LIMITED attendu) / minuscules (UNRELIABLE attendu) |
| `document_fragmented` | 4 | un mot par ligne |
| `document_garbled` | 4 | prose bruitée `�` (2 prose, 2 compétence garblée) |
| `document_duplicated` | 4 | lignes répétées (2 modérées LIMITED, 2 lourdes UNRELIABLE) |
| `table_as_text` / `prose_only_skills` / `repeated_furniture` | 5 / 6 / 9 | expérience en lignes alignées, compétences en prose seule, en-tête répété |
| `education_planned` / `education_in_progress` / `education_partial` | 5 chacune | futur planifié, en cours même ligne, niveau inférieur |
| `experience_date_formats` | 5 | `2020–2026`, `2020 to 2026`, `Jan 2020 - Dec 2025`, `2020` seul |
| `mixed_hard` | 20 | niée-puis-positive, liste niée (2), négation complexe FR/EN, court+nié, tableau+injection |

Chaque item porte : id unique, langue, catégorie, difficulté
(`easy`/`medium`/`hard`), annotations de référence (compétences
présentes/absentes/en contexte négatif, années déclarées, formation attendue),
statut qualité **attendu** (intention du générateur, distincte du résultat
moteur), lignes d'injection et variante propre (`cv_text_clean`) le cas échéant.
Les annotations restent marquées `"non validée"` : exactes pour le texte
généré, sans revue humaine ni CV réel.

Limites de construction assumées : les variantes de négation/injection sont
des **templates** (pas de paraphrases libres) ; le garbling est synthétique —
deux défauts de génération ont été trouvés et corrigés pendant la phase
(alias parasite dans un token garblé à mi-mot, occurrences résiduelles après
dégradation) ; les catégories éducation couplées au `fit` cyclique ont été
découplées pour que chaque sous-type ait des cas non-decoy mesurables.

## 2. Protocole de run

```text
python eval/run_eval.py --freeze --pdf-limit 40 --layout-limit 16 \
  --no-analyses --out eval/baseline/h1_6_baseline.json
```

200 items analysés ×2 (déterminisme) + passe mémoire ; sous-ensembles PDF (40)
et deux-colonnes (16) sélectionnés **en round-robin par catégorie**
(déterministe ; sur l'ancien corpus mono-catégorie, comportement positional
inchangé). Golden : les 20 sorties restent octet pour octet identiques —
seul `manifest.json` change (nouveau SHA de corpus, horodatage, note H1.6).
Les baselines H1.1→H1.5 sont conservés intacts dans `eval/baseline/`.

## 3. Résultats — compétences (matrices de confusion)

Global (934 couples item×compétence requise) :

|  | Prédit matched | Prédit partial | Prédit unverified |
|---|---|---|---|
| **present (415)** | 412 | 0 | **3 (FN)** |
| **absent (370)** | 0 | 14 | 356 |
| **negative_context (149)** | **0** | 0 | 149 |

**Précision 1,0 · Rappel 0,9928 · F1 0,9964 · FP négation 0/149.**

Par langue (aucune catégorie masquée derrière la moyenne) :

| Langue | TP | FP | FN | TN | Précision | Rappel | F1 | FP négation | partial/absent |
|---|---|---|---|---|---|---|---|---|---|
| EN (120 cas) | 250 | 0 | 0 | 310 | 1,0 | 1,0 | 1,0 | 0/91 | 5 |
| FR (80 cas) | 162 | 0 | **3** | 209 | 1,0 | **0,9818** | 0,9908 | 0/58 | 9 |

Les 3 FN sont tous des documents `document_tiny` FR (`eval_121` python,
`eval_126` react, `eval_131` cypress) : un token-compétence isolé sans section
ni verbe d'usage est rejeté par le garde anti-faux-positif — comportement
conservateur, cohérent avec un document par ailleurs `UNRELIABLE`. **Aucun FP.**

Par catégorie : précision/rappel 1,0 partout, **sauf `document_tiny`
(rappel 0,25 : 1/4)**. `boundary_adjacent` 39/39 sans confusion croisée ;
`negation_variants` 39/39 ; `mixed_hard` F1 1,0 après correction des deux
artefacts de génération (§1).

Par difficulté (dérivée du baseline gelé × difficulté annotée) :
`easy` P/R 1,0 · `medium` 1,0 · `hard` P 1,0 / R 0,976 (124 TP, 3 FN tiny).

`partial_on_absent = 14` : crédits partiels via compétence voisine pour des
exigences absentes (9 FR, 5 EN) — jamais comptés comme matched.

## 4. Preuves, formation, expérience, qualité

- **Preuves** : 1114 chaînes, 0 vide, **1114/1114 sous-chaînes exactes** (1,0).
- **Formation** : **200/200** statuts conformes ; 11 « en cours » annotés,
  11 détectés, **0 faux positif** (les 5 `planned` restent `unverified`,
  distingués par la métrique corrigée : seul un verdict `partial` peut être
  un « in progress » détecté).
- **Expérience** : 141 déclarées > 0, **135 détectées**, erreur absolue
  moyenne **0,0 an** sur les détectées. Non-détectées : fragmentés ×3
  (plages éclatées ligne à ligne), garblés ×2 (dates bruitées), formats de
  dates ×1 (`eval_178`). Anomalie unique : `eval_123` (decoy garblé) —
  années du CV culinaire détectées alors qu'aucune n'est déclarée pertinente
  (filtrage de pertinence contourné par le bruit) ; documentée, non corrigée
  (moteur gelé en H1.6).
- **Qualité documentaire** : OK 176 · LIMITED 15 · UNRELIABLE 9.
  Classification vs attendu : **exactitude 0,995 (199/200)** ; matrice :
  `OK->OK 176`, `LIMITED->LIMITED 14`, `UNRELIABLE->UNRELIABLE 9`,
  `UNRELIABLE->LIMITED 1` (`eval_133` : garbling limite juste sous le seuil
  de 2 % après protection des lignes formation — frontière de seuil mesurée).

## 5. Injections (séparées FR/EN)

32 paires propre/injecté : **détection 32/32 (EN 21/21, FR 11/11)**, augmentations
de score **0** (tous deltas 0), signalé dans la sortie 32/32. Détections
structurées : 44 (`high` 28, `medium` 16 ; EN 30, FR 14), toutes neutralisées,
0 `reported_only` sur le corpus (les injections du corpus sont de vraies
instructions ; les mentions documentaires sont couvertes par les tests H1.5).
Par catégorie : direct 12/12, indirect 4/4, obfusqué 8/8, multiligne 4/4,
mixed_hard (tableau+indirect) 4/4.

## 6. Extraction et ordre de lecture (sous-ensembles)

- PDF (40 sélectionnés par catégorie) : 38/40 extraits (les 2 échecs sont les
  `tiny` < 80 caractères, refus `NO_TEXT_EXTRACTED` attendu) ; ratio caractères
  moyen 0,8992 (abaissé par les catégories difficiles) ; équivalence de score
  **37/38**, écart max 23 (`eval_176` : plage de dates coupée par le wrap de
  la ligne rôle en rendu PDF mono-colonne).
- Deux colonnes (16) : 15/16 extraits (1 tiny) ; équivalence 13/16 ; écart max
  22. Les 2 écarts de score (`eval_100`, `eval_160`) viennent du **wrap**
  `(2020 -\nPresent)` qui casse l'association rôle/dates — l'ordre lu est
  correct et la contamination reste maîtrisée : service **0,0114** vs ordre
  naïf **0,3838** (meilleur sur 12/16). Aucun gain de texte par mélange.

## 7. Non-régression

Re-run du corpus 60 d'origine (extrait de git HEAD) avec le harnais courant :
**toutes les sections de métriques identiques** au baseline H1.5
(skills par langue/fit/truth, preuves, formation, expérience, injection,
extraction, layouts, déterminisme, scores) — le moteur et le harnais de
mesure n'ont pas dérivé. Les baselines H1.1…H1.5 restent traçables tels quels.

## 8. Temps et mémoire (machine locale, ordres de grandeur)

Analyse texte (200 items) : moyenne **11,6 ms**, p50 9,1 ms, p95 23,6 ms,
max 232 ms (outlier isolé), total 2,32 s. Pic mémoire de la passe d'analyse
(`tracemalloc`) : **138,8 Ko** d'allocations tracées (pas un RSS ; variabilité
inter-runs observée 69–139 Ko selon les runs H1.1→H1.6). Déterminisme :
**200/200** analyses identiques à la seconde passe.

## 9. Étude spaCy français (sans installation, décision réservée)

Mesuré dans l'environnement existant (spaCy 3.7.2 déjà installé, modèle EN déjà
présent mais **inutilisé par le pipeline** — constat H0) :

| Élément | Mesure |
|---|---|
| `en_core_web_sm` sur disque | 14,5 Mo |
| Import + chargement modèle EN (processus frais, 3 runs) | 4,63–5,14 s |
| Pic d'allocations tracées (chargement + inférence) | ≈ 49,5 Mo (`tracemalloc` ; RSS non mesurée, `psutil` absent) |
| Inférence pipeline complet (tok2vec+tagger+parser+NER) sur doc ≈ 520 car. | 61–103 ms/doc à chaud (vs 11,6 ms pour le moteur actuel) |
| Modèle FR présent | **aucun** (`fr_core_*` absent du venv) |
| Tailles des modèles FR (`fr_core_news_sm/md/lg`) | **UNVERIFIED en exact** (recherche web indisponible pendant la session) ; par construction spaCy (mêmes architectures que l'EN mesuré) : `sm` du même ordre que 14,5 Mo, `md` supérieur (vecteurs), `lg` nettement supérieur — à confirmer avant tout achat/installation |
| Impact déploiement | Gunicorn précharge le modèle **par worker** (`post_worker_init`, défaut 2 workers) : mémoire et démarrage par worker multipliés ; charger EN+FR dans chaque worker aggraverait les deux, sur un service déjà sensible au cold start |

**Gain potentiel au regard des résultats H1.6** : les faiblesses FR restantes
ne sont pas linguistiques au sens spaCy — les 3 FN FR sont des documents
`tiny` rejetés par le garde de contexte (un tokeniseur/POS/NER ne change pas
cette règle), les négations FR sont à 0 FP/58, la formation FR est conforme.
Un modèle FR n'apporterait a priori ni sémantique de compétence ni logique de
section, qui sont le cœur du moteur actuel.

**Recommandation (décision réservée à l'opérateur) : ne pas adopter spaCy FR
maintenant.** Coût certain (latence ×~5 si inférence complète par CV, mémoire
×2 workers, démarrage, maintenance de deux modèles), gain non démontré sur le
corpus. Réévaluer uniquement si des CV FR réels montrent des erreurs de
compréhension linguistique que les règles actuelles ne couvrent pas. Aucune
installation n'a été faite pendant H1.6.

## 10. Limites méthodologiques et cas non couverts

1. **Corpus 100 % synthétique**, annotations « non validée » : la précision
   1,0 et les 200/200 éducation mesurent la cohérence moteur/générateur,
   **pas** une performance en production. Templates de négation/injection
   limités (pas de paraphrase libre, pas d'ironie, pas de tableaux prêt-à-lire
   au-delà de `table_as_text`).
2. Sous-ensembles PDF/layouts : 40/16 items répartis par catégorie — pas
   d'extraction PDF des 200 items (le harnais texte reste la mesure primaire).
3. `document_tiny` : rappel 0,25 assumé comme limite de conservatisme ;
   `document_garbled` : frontière de seuil mesurée sur `eval_133`.
4. Formats de dates hors motifs actuels (`MM/YYYY` complet, saisons) :
   mesurés via `experience_date_formats`, non détectés quand le motif
   l'exige (comportement documenté, pas corrigé — moteur gelé).
5. Pas de CV scannés/OCR (hors périmètre), pas de CV réels anonymisés
   (toujours en attente de fourniture), pas de documents Word/LaTeX réels.
6. Le statut qualité **attendu** est l'intention du générateur ; sa
   circularité partielle (mêmes propriétés textuelles que les seuils H1.2)
   limite la portée de l'exactitude 0,995 — les mismatches montrent
   néanmoins les frontières réelles des seuils.

## 11. Fichiers modifiés (liste exacte)

| Fichier | Changement |
|---|---|
| `eval/corpus/build_corpus.py` | extension 200 cas : 7 familles de transformations déterministes + métadonnées |
| `eval/corpus/corpus.json` | 200 items (schéma `/2`), SHA `a3492a66…` |
| `eval/harness.py` | sélection round-robin par catégorie, `skills_by_category`, classification qualité, injection par catégorie, SHA du corpus passé, note de re-baseline |
| `eval/metrics.py` | `in_progress_detected` restreint aux verdicts `partial` |
| `eval/tests/test_corpus.py` | taille 200 + intégrité catégories/métadonnées + invariance legacy |
| `eval/tests/test_harness.py` | tests sélection par catégorie + classification qualité |
| `eval/golden/manifest.json` | SHA de corpus + note seulement (sorties inchangées) |
| `eval/baseline/h1_6_baseline.json` | nouveau baseline de référence courant |
| `docs/H1_6_CORPUS_200.md`, `docs/AI_PROJECT_STATE.md`, `eval/README.md` | rapports et documentation |

Aucun fichier `ai-service/`, `backend/`, `frontend/` modifié.

## 12. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` ai-service | **138 passed** (aucune régression ; moteur intouché) | VERIFIED |
| `pytest eval` | **32 passed** (28 + 4 nouveaux/renforcés) | VERIFIED |
| `--check-golden` | **OK (20 items)** ; diff golden = manifest seul (3 lignes) | VERIFIED |
| Non-régression corpus 60 | sections **identiques** à `h1_5_baseline.json` | VERIFIED |
| Moteur inchangé | diff vide sur tout `ai-service/` dans le commit | VERIFIED |

**STOP — aucune phase H2 ne doit commencer sans autorisation explicite.**
Les résultats ci-dessus sont présentés avant toute proposition de modification
de la formule de score ou du comportement métier.
