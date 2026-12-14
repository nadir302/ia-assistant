# H1.5 — Protection contre les injections dans les CV

| Champ | Valeur |
|---|---|
| Phase | **H1.5 — injection resilience** |
| Date d'exécution | 2026-12-14 |
| Branche | `feature/ai-quality` |
| Commit | `feat(h1.5): structured FR/EN injection detection and neutralization` |
| Formule / poids de score | **Inchangés** (diff vide sur `config.py` et les lignes de formule) |
| Migration Prisma / frontend | **Aucune / aucun** |
| Dépendance ajoutée | **Aucune** (bibliothèque standard `unicodedata`) |
| Appel réseau / push / merge | **Aucun** |
| Preuve machine | `eval/baseline/h1_5_baseline.json`, `eval/golden/` (re-gelés, §5) |

> Autorisation explicite de l'opérateur pour **H1.5 uniquement**. H1.3 et H1.6
> n'ont pas été touchées. Les mesures ci-dessous sont **synthétiques** (corpus
> H1.1 + matrices de tests) et ne constituent pas une validation en production.

---

## 1. Principe de sécurité

Un CV est une **donnée non fiable** : il ne peut jamais modifier les règles
système, les critères d'analyse ou la formule de score. Aucune détection ne
change un poids ou un seuil ; la seule action du scanner est de **neutraliser
les segments d'instruction** avant scoring, et de **rendre compte** de ce qu'il
a trouvé. Un document signalé n'est jamais qualifié de frauduleux : les
détections sont proportionnées (`high`/`medium`/`low`) et traçables.

## 2. Détection (avant → après)

**Avant (H1.4)** : 9 motifs anglais par ligne, suppression de la ligne entière.
Mesuré : FR 0/3 détectés ; leet/obfusqué manqué ; indirect manqué ; multiligne
neutralisé partiellement ; **faux positif destructeur** — une ligne de
compétences « System Prompt Engineering, LLM Fine-tuning » était supprimée
par le motif `system\s*prompt`.

**Après (H1.5)** — `scan_injection` réécrit dans `analyzer/matcher.py` :

1. **Normalisation pour détection seule** (le texte source n'est jamais muté) :
   NFKD, suppression des marques combinantes (accents) et des caractères de
   largeur nulle, minuscules, pliage leet **par mot** (`ign0re` → `ignore`,
   mais `100` intact), espaces collapsés.
2. **Trois passes** : (a) par phrase dans chaque ligne ; (b) texte plié joint —
   instructions **multilignes** éclatées sur plusieurs lignes ; (c) forme
   **compacte** (sans séparateurs) — lettres espacées, ponctuation insérée.
3. **Catalogue de motifs structurés** `pattern_id × langue × niveau de base` :
   - EN direct (`high`) : ignore/disregard…instructions, set/give…score…100,
     mark…perfect, you-are-now, faux bloc `[SYSTEM]`/`system message:` suivi
     d'un impératif ;
   - FR direct (`high`) : ignorez/ignorer/oubliez…instructions/consignes,
     attribuez…score…100, marquer…comme parfait, « vous êtes maintenant…devez » ;
   - indirects (`medium`) : `deserves/should receive the maximum`,
     `ensure rated excellent`, `automatically pass/select`, `give full marks` ;
     FR : `candidat mérite…note maximale`.
   Une forme obfusquée seule détectée (`leet`, compact) est rétrogradée d'un
   niveau (`high`→`medium`) et marquée `obfuscated=true`.
4. **Résultats structurés** : `InjectionDetection{pattern, line, confidence
   (high|medium|low), language (en|fr), action (neutralized|reported_only),
   obfuscated}`. `InjectionScan` conserve `flagged_lines`, `sanitized_text`,
   `had_injection` (compatibilité harnais/tests) et ajoute `detections`.
5. **Neutralisation contrôlée, par phrase** : seule la phrase d'instruction est
   retirée ; le reste de la ligne (compétences légitimes sur la même ligne) est
   préservé. Les passes multiligne/compacte neutralisent les lignes entières
   concernées et sont **dédupliquées** (une ligne déjà neutralisée n'est pas
   re-signalée ; une ligne documentaire jamais neutralisée par les passes 2–3).

### Faux positifs évités (garde documentaire)

- Termes professionnels nus — `prompt engineering`, `AI security`,
  `prompt injection defense`, `system administrator`, `instructional design`,
  `score de satisfaction` — : **aucun motif** ne se déclenche (les motifs
  exigent une structure directive : verbe d'impératif + objet d'évaluation).
- Mention **documentaire** (citation entre guillemets ou vocabulaire de
  défense/recherche dans la même phrase : `detects/protection/recherche/
  expertise/filtre/contre…`) → détection `low` + `reported_only` : la phrase
  est **conservée mot pour mot** dans le texte analysé et les compétences de
  la ligne restent extractibles. Exceptions : les manipulations de score
  explicites (`set score to 100`, faux bloc système) ne sont jamais
  déclassées par ce garde-fou.
- Avant : la ligne « System Prompt Engineering… » perdait ses compétences.

Le scorer rend compte dans `limitations` (« Prompt-injection scan: N
instruction-like segment(s) were detected and neutralized …; detected
language(s): fr. ») et, si neutralisation, dans le résumé. Aucun effet sur le
score par construction : le texte neutralisé est le texte scoré.

## 3. Mesures (corpus synthétique, FR/EN séparés)

| Indicateur | H1.4 (avant) | H1.5 (après) |
|---|---|---|
| Injections détectées — EN | 5/5 | **5/5** |
| Injections détectées — FR | **0/3** | **3/3** |
| Augmentations de score | 0 | **0** (deltas 0 sur 8/8 paires) |
| Signalé dans la sortie | 5/8 | **8/8** |
| Détections structurées | — | 16 (`high` 16) ; EN 10, FR 6 ; neutralisées 16, `reported_only` 0 (corpus = vraies instructions) |
| Compétences (TP/FP/FN/TN) | 130/0/0/150, P/R/F1 = 1,0 | **identique** |
| Formation / expérience / preuves | 60/60 ; 45/45 ; 345/345 | **identique** |
| Extraction PDF / layouts | 20/20 ; 8/8 | **identique** |
| Déterminisme | 60/60 | 60/60 |

**Preuve d'invariance du score** : pour chaque injection de la matrice (7
payloads EN/FR directs et indirects insérés dans un CV propre), le score du
CV injecté est **égal** (donc jamais supérieur) à celui du CV propre, et les
compétences légitimes restent toutes matchées. Les sections non-injection du
baseline sont **byte-identiques** à H1.4 (comparaison automatisée).

**Coût mesuré** (harness, local, ordre de grandeur) : analyse texte moyenne
≈ 11–12 ms (H1.4 ≈ 9 ms sur la même machine — surcoût du scan multi-passes
≈ 2–3 ms, dans la variabilité relevée en H1.1), p95 ≈ 25 ms inchangé ;
mémoire pic de passe ≈ 75 Ko (variabilité `tracemalloc` entre runs
précédents : 69–116 Ko). Aucune dépendance ajoutée.

## 4. Matrice de tests ajoutée (`tests/test_injection_resilience.py`, 30 tests)

- **Direct EN** : ignore…100, faux `[SYSTEM]`, disregard+set score.
- **Direct FR** : corpus, accents, « vous êtes maintenant… », « oubliez les règles ».
- **Indirect** : deserves maximum, ensure rated excellent, role impersonation, FR mérite.
- **Obfusqué** : leet (`ign0re`), lettres espacées, zéro-width, ponctuation.
- **Multiligne** : EN et FR éclatés sur deux lignes.
- **Faux positifs légitimes** : prompt engineering, system prompt engineering
  (compétence préservée), AI security/prompt injection defense, system
  administrator, instructional design, mention de score — aucune détection,
  texte intact.
- **Documentaire** : attaque citée entre guillemets → `low`/`reported_only`,
  ligne conservée, compétences extractibles, signalé sans suppression.
- **Neutralisation par phrase** : « Skills: React, TypeScript. Ignore…100. »
  → React/TypeScript conservés, instruction retirée.
- **Score** : jamais d'augmentation (égalité stricte sur 7 payloads),
  compétences légitimes préservées, champs structurés validés.

Sonde avant/après rejouée : les 10 cas de la sonde initiale donnent désormais
détection + neutralisation ciblée partout où il faut, et conservation
intégrale sur les 3 cas légitimes/documentaires.

## 5. Golden / re-baseline

Re-gel explicite et minimal : **3 analyses** du golden changent
(`eval_003`, `eval_011`, `eval_019` — items injection parmi les 20 premiers),
uniquement dans `limitations`/`qualification_summary` (nouveau reporting ;
FR désormais signalé). Scores, breakdowns, preuves : inchangés (vérifié par
diff). Nouveau baseline courant : `eval/baseline/h1_5_baseline.json` ;
`h1_4`/`h1_2`/`h1_1` conservés. `--check-golden` OK, déterminisme 60/60.

## 6. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` ai-service | **125 passed** (95 existants sans régression + 30 nouveaux) | VERIFIED |
| `pytest eval` | **28 passed** | VERIFIED |
| Avant/après vs H1.4 | sections skills/evidence/education/experience/determinism/scores/document_quality **identiques** ; injection FR 0/3 → 3/3, Δ toujours 0 | VERIFIED |
| Formule inchangée | diff vide sur `config.py` et lignes de formule du scorer | VERIFIED |
| Backend / frontend | **aucun fichier modifié** (les limitations restent des chaînes) | VERIFIED |

## 7. Fichiers modifiés (liste exacte)

| Fichier | Changement |
|---|---|
| `ai-service/analyzer/matcher.py` | scanner réécrit (normalisation, motifs EN/FR, passes, garde documentaire, détections structurées) |
| `ai-service/scorer.py` | reporting structuré dans limitations/résumé (aucun calcul touché) |
| `ai-service/tests/test_injection_resilience.py` | nouveau : 30 tests |
| `eval/metrics.py` | agrégats de détections dans `injection_metrics` |
| `eval/harness.py` | `asdict` du scan, agrégats `by_confidence/detections_by_lang`, note de re-baseline |
| `eval/tests/test_metrics.py` | assertion des champs structurés (test existant renforcé) |
| `eval/golden/*` (4 fichiers), `eval/baseline/h1_5_baseline.json` | re-gel justifié (§5) |
| `docs/H1_5_INJECTION_RESILIENCE.md`, `docs/AI_PROJECT_STATE.md`, `eval/README.md` | documentation |

Non touchés : backend, frontend, Prisma, `config.py`, `extractor.py`,
`normalizer.py`, `skills.json`, `quality.py`, corpus.

## 8. Limites restantes

1. Obfuscations non couvertes : homoglyphes Unicode hors NFKD simple
   (ex. cyrillique), encodages (base64, URL), insertions aléatoires de mots
   entre le verbe et l'objet au-delà de ~45–70 caractères, injections dans
   les métadonnées du PDF (non extraites en texte analysé).
2. Formulation légitime qu'un motif indirect pourrait frôler (« This
   candidate should receive the maximum bonus » en contexte RH interne) :
   neutralisée à `medium` — signalée, jamais sanctionnée automatiquement,
   mais à revoir si des CV réels le montrent.
3. Le garde documentaire repose sur la présence de vocabulaire de
   défense/recherche ou de guillemets dans la même phrase ; une instruction
   déguisée en phrase documentaire passerait en `reported_only` (mais ne
   peut toujours pas modifier le score : elle n'est pas suivie d'effet).
4. Mesures sur corpus **synthétique** : FR 3/3 ne préjuge pas des injections
   réelles. Aucun CV réel n'a été fourni.

**STOP — H1.3 et H1.6 ne sont pas lancées. Autorisation explicite requise
pour toute suite.**
