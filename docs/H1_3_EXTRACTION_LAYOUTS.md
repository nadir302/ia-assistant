# H1.3 — Extraction documentaire et mises en page

| Champ | Valeur |
|---|---|
| Phase | **H1.3 — extraction & layouts** |
| Date d'exécution | 2026-12-14 |
| Référence de départ | `d2c9a0e` (H1.5) + `eval/baseline/h1_5_baseline.json` |
| Commit | `feat(h1.3): robust page extraction for tables, columns and repeated furniture` |
| Fichiers métier touchés | **`ai-service/analyzer/extractor.py` uniquement** (+ tests) |
| Formule / matching H1.4 / injection H1.5 / seuils H1.2 | **Inchangés** (diff vide vérifié) |
| Migration / frontend / backend / dépendance | **Aucune** |
| Golden | **Inchangés** (`--check-golden` OK sans re-gel) |
| Appel réseau / push / merge | **Aucun** |

> Autorisation explicite de l'opérateur pour **H1.3 uniquement**. L'arbre était
> propre au départ (seul `backend/scripts/h1_0_f_live_ai_smoke.ts` non suivi,
> toujours exclu). Mesures sur fixtures **synthétiques générées** — pas une
> validation sur CV réels.

---

## 1. Défauts reproduits avant modification (sondes reproductibles)

Six fixtures PDF générées de façon déterministe (fpdf), extraites et scorées
avant/après avec le même script :

| Sonde | Avant (H1.5) | Après (H1.3) |
|---|---|---|
| **P1 — multipage** (en-tête « Jane Doe - CV » + pied « Page N » sur 3 pages) | en-tête répété ×3, pieds Page 1/2/3 présents (18 lignes) | en-tête conservé sur la 1ʳᵉ page seulement, Page 2/3 retirés (14 lignes, 0 doublon) ; score 100 inchangé |
| **P2 — doublons consécutifs** (« Team player » ×3) | ×3 conservés | ×1 (résidu toujours ≥ seuil d'analysabilité) |
| **P3 — tableau sans bordures** (rôle \| entreprise \| dates) | **éclaté en colonnes** : rôles, puis entreprises, puis dates ; années non détectées (`years=[]`), score 75 | lignes-rangs restaurées : `Frontend Engineer NovaTech 2020 - Present`… ; années détectées (6,0), score **100**, ordre chronologique préservé |
| **P4 — tableau réglé** (compétences) | lignes `Python Intermediate` : **python non matché**, score 69 | lignes `Python \| Intermediate` : python matché, score 89 |
| **P5 — en-tête pleine largeur + 2 colonnes** | correct (score 100), fragment e-mail relégué en colonne gauche | inchangé (défaut cosmétique résiduel, §6) |
| **P6 — sidebar étroite** | **entrelacé** : `SKILLS Jane Doe`, `React Frontend Engineer`… (gutter rejeté : < 8 mots à gauche) | bloc sidebar puis bloc principal, lignes pures ; score 100 dans les deux cas |

## 2. Correctifs (extractor.py uniquement)

1. **Tableaux réglés** (stratégie `lines` de pdfplumber, jamais `text` — voir
   §5) : lignes rendues `cellule | cellule`, insérées à leur position
   verticale ; les mots consommés sont exclus du flux libre. Le délimiteur
   `|` restaure la détection des compétences en tableau via les règles H1.4
   inchangées.
2. **Garde anti-table pour les tableaux sans bordures**
   (`_looks_like_aligned_table`) : si les segments séparés par le gutter sont
   des cellules courtes (≥ 3 lignes à ≥ 3 segments ≤ 3 mots, ou ≥ 80 % de
   lignes croisées courtes), le page reste en lecture par lignes — rôle,
   entreprise et dates restent ensemble. Une sidebar (segments longs d'un
   côté) n'est pas classée tableau.
3. **Sidebar courte** : seuil de mots par côté du gutter 8 → 5 (l'exigence
   de lignes distinctes et le garde-fou tableau ci-dessus bornent le risque
   de faux gutter sur fragments alignés à droite).
4. **En-têtes/pieds répétés** : lignes des 2 premières/dernières lignes
   non vides, normalisées chiffres (`Page 2` ≡ `Page 3`), présentes sur ≥ la
   moitié des pages (min 2) → retirées des pages suivantes ; la première
   page reste intégrale. Les limites de pages restent des sauts de ligne
   (texte joint page par page comme avant).
5. **Doublons consécutifs** : séries de lignes identiques consécutives
   réduites à une — **uniquement si le résidu reste ≥ `MIN_TEXT_CHARS`** :
   un document intégralement dupliqué conserve son texte brut pour que le
   refus qualité H1.2 (`DOCUMENT_UNRELIABLE`) reste inchangé (test H1.2 vert).

Non modifié : ordre des colonnes prose (inchangé, contamination mesurée
0,0 sur le harnais), regroupement par y, seuils H1.2, tout le matching.

## 3. Mesures

| Indicateur | Avant (H1.5) | Après (H1.3) |
|---|---|---|
| Corpus harnais (60 items) — toutes sections | référence H1.5 | **identiques** (comparaison automatisée, hors timings) |
| Extraction PDF (20) / layouts 2 col. (8) | 20/20, ratio 0,9876 ; 8/8, contamination 0,0 | **identiques** |
| Golden | gelés H1.5 | **inchangés, `--check-golden` OK sans re-gel** |
| P3 tableau sans bordures | années perdues, score 75 | années restaurées, score 100, chronologie préservée |
| P4 tableau réglé | python manquant, 69 | python matché, 89 |
| P6 sidebar | entrelacé | colonnes pures, 100 |
| P1 multipage | 3 en-têtes + 3 pieds | 1 en-tête, 1 pied (page 1), contenu intact |
| Injection post-extraction | — | pied répété injecté : détecté/neutralisé, score égal au propre, compétences préservées (test dédié) |
| Coût local | moyenne ≈ 11,3 ms, pic ≈ 75 Ko | moyenne ≈ 11,0–11,6 ms, pic ≈ 75 Ko (variabilité inter-runs) |

Aucune extraction ne gagne de texte en mélangeant les colonnes : les gains
sont la **suppression de bruit répété** (P1/P2) et la **restauration d'ordre**
(P3/P4/P6), preuves toujours sous-chaînes exactes du texte extrait (tests).

## 4. Vérifications

| Vérification | Résultat | Niveau |
|---|---|---|
| `pytest` ai-service | **138 passed** (125 existants sans régression + 13 nouveaux `test_extraction_layouts.py`) | VERIFIED |
| `pytest eval` | **28 passed** | VERIFIED |
| `--check-golden` | **OK (20 items)** sans aucun re-gel ; déterminisme 60/60 au run complet | VERIFIED |
| Comparaison vs `h1_5_baseline.json` | toutes sections **identiques** hors timings | VERIFIED |
| Formule/matching/injection/qualité | diff vide sur `config.py`, `scorer.py`, `matcher.py`, `schemas.py`, `quality.py`, `skills.json`, backend, frontend | VERIFIED |

Couverture ajoutée : mono-colonne contrôle, multipage (ordre des sections,
preuves exactes), en-tête/pied répétés, doublons (dont document intégralement
dupliqué → quarantaine qualité préservée), tableau sans bordures (lignes,
chronologie, années), tableau réglé (délimiteurs + compétences), prose deux
colonnes (non-entrelacement), sidebar étroite (lignes pures), injection dans
un pied répété après extraction (score inchangé).

## 5. Choix écartés (mesurés)

- **Stratégie `text` de pdfplumber pour les tableaux sans bordures** :
  testée sur la prose deux colonnes du harnais — elle y produit un faux
  tableau découpant les phrases (`Experience p|rofessionne`). Écartée ; le
  garde-fou par segments couvre le cas sans bordures sans ce risque.
- **Marqueur de page explicite** dans le texte : les sauts de ligne existants
  suffisent aux détecteurs de sections ; un marqueur serait du bruit.

## 6. Limites restantes

1. P5 : le fragment d'en-tête pleine largeur qui passe à la ligne
   (`- jane@example.com`) est classé dans la colonne gauche — ordre cosmétique,
   aucun impact score mesuré.
2. Tableau sans bordures dont la plupart des cellules dépassent 3 mots :
   le garde-fou ne le classe pas tableau → repli sur le comportement antérieur
   (colonnes), sans dégradation par rapport à H1.5.
3. Caractères de remplacement : inchangés (transmis tels quels, signalés par
   la qualité H1.2 dont les seuils sont gelés) — un glyphe perdu à la
   génération du PDF n'est pas récupérable côté extraction.
4. Texte fragmenté (rotations, exposants) : tolérance y inchangée.
5. En-têtes/pieds : seules les 2 premières/dernières lignes non vides des
   pages sont éligibles, et la première page est toujours conservée intacte.
6. Fixtures **synthétiques** générées par fpdf ; la diversité des CV réels
   (Word, LaTeX, gabarits graphiques) reste non couverte.

## 7. Fichiers modifiés (liste exacte)

| Fichier | Changement |
|---|---|
| `ai-service/analyzer/extractor.py` | tableaux réglés, garde anti-table, seuil sidebar, en-têtes/pieds répétés, doublons consécutifs |
| `ai-service/tests/test_extraction_layouts.py` | nouveau : 13 tests |
| `eval/baseline/h1_3_baseline.json` | nouveau baseline (contenu identique à H1.5 hors timings ; golden non re-gelés) |
| `docs/H1_3_EXTRACTION_LAYOUTS.md`, `docs/AI_PROJECT_STATE.md`, `eval/README.md` | documentation |

Non touchés : `scorer.py`, `matcher.py` (matching + injection H1.4/H1.5),
`schemas.py`, `quality.py` (seuils H1.2), `config.py`, `skills.json`,
backend, frontend, Prisma, corpus, golden.

**STOP — H1.6 n'est pas lancée. Autorisation explicite requise.**
