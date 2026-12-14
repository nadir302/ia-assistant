# Protocole CV réels anonymisés — `eval/private/` (préparation, aucune évaluation exécutée)

| Champ | Valeur |
|---|---|
| Objet | Préparer la réception de CV réels anonymisés pour la validation externe (H2.3) |
| État | **Aucun CV réel reçu ni lu à ce jour** — dossier `eval/private/` absent au 2026-12-14 |
| Autorisation requise avant exécution | Fourniture des CV par l'opérateur + GO explicite sur le plan H2.3 |

---

## 1. Protection git (vérifié le 2026-12-14)

- `eval/.gitignore` contient `private/` (ligne 5, ajoutée à cette étape).
- `git check-ignore -v eval/private/exemple.pdf` → **exit 0**, règle
  `eval/.gitignore:5:private/` correspondante (sous-dossiers inclus).
- `git ls-files eval/private` → **vide** (rien de suivi).
- Le dossier n'existe pas encore sur la machine : à créer au moment du dépôt
  (`eval/private/`), sans y ajouter de fichier de suivi (pas de `.gitkeep` —
  il serait ignoré de toute façon).
- Avant tout run futur : re-vérifier ces trois points ; si un fichier de
  `eval/private/` apparaît dans `git status`, **arrêter** (règle cassée).

## 2. Règle de confidentialité (non négociable)

**Aucun contenu de ces CV ne doit apparaître dans les journaux, rapports,
messages, commits ou sorties de terminal.** Seules des **métriques agrégées**
(précision/rappel, taux, distributions) et des identifiants techniques
(`eval_private_001`…) sortent du dossier. Les extraits de preuves annotés
(§4) restent dans les fichiers d'annotation locaux, jamais recopiés dans un
rapport — tout exemple cité dans un rapport futur sera **synthétique ou
tronqué/anonymisé au-delà de toute réidentification**, avec accord.

## 3. Checklist d'anonymisation (par CV, avant dépôt)

Consentement de la personne obtenu pour une validation **locale** du moteur
(finalité, conservation, suppression — tracé dans le manifeste §5) :

- [ ] Nom et prénom retirés (ou remplacés par un pseudonyme stable `CANDIDAT_N`)
- [ ] Téléphone, email, adresse postale, ville précise si identifiante retirés
- [ ] Photo supprimée ; liens (LinkedIn, portfolio, GitHub) retirés ou réduits au domaine
- [ ] Date de naissance / âge exacts retirés
- [ ] Employeurs : conserver le secteur et la taille si possible, supprimer le nom si identifiable dans un petit marché ; sinon pseudonymiser (`ENTREPRISE_A`)
- [ ] Dates conservées (mois/année nécessaires aux métriques expérience) — décalées de façon cohérente seulement si un accord préalable le prévoit, et documenté dans l'annotation
- [ ] Établissements de formation : conserver le **niveau/type** (licence, master, école d'ingénieurs…), pseudonymiser le nom si nécessaire
- [ ] Aucune information sensible annexe (santé, famille, opinions) nécessaire à l'analyse
- [ ] Relecture humaine complète du fichier anonymisé (métadonnées PDF nettoyées si possible : auteur/titre du document)
- [ ] Fichier déposé sous le nom technique uniquement : `eval/private/cv_001.pdf` (aucun nom réel dans le nom de fichier)
- [ ] Vérification `git status` : le fichier n'apparaît pas (ignoré)

## 4. Modèle d'annotation (un fichier par CV, rempli par l'opérateur/annotateur)

Créer `eval/private/cv_001.annotation.json` à côté du PDF. Court, factuel,
sans nom. Les extraits entre guillemets sont **courts et limités au passage
justifiant** l'annotation.

```json
{
  "id": "eval_private_001",
  "lang": "fr",
  "document_type": "single_column | two_column | table | mixed",
  "consent": true,
  "skills_present": [
    {"skill": "python", "excerpt": "Développement Python en production"},
    {"skill": "sql", "excerpt": "requêtes SQL complexes"}
  ],
  "skills_absent": ["kubernetes"],
  "skills_negated": ["java"],
  "relevant_years": 4,
  "education_level": "master",
  "education_in_progress": false,
  "notes": "une ligne libre maximum, sans donnée identifiante"
}
```

Règles de remplissage :

- `skills_present` : uniquement les compétences **démontrables dans le texte**
  (extrait à l'appui) — pas de devinette hors CV ; reprendre si possible les
  noms canoniques du moteur (60 compétences, `ai-service/data/skills.json`),
  sinon le terme tel qu'écrit.
- `skills_absent` : compétences de l'offre associée absentes du CV (ou `[]`).
- `skills_negated` : compétences explicitement niées (« aucune expérience en… »).
- `relevant_years` : années d'expérience **pertinente pour l'offre annotée**
  (arrondi à l'entier, bornes incluses dans les dates du CV).
- `education_level` : `none | bac+2 | licence | master | doctorat | autre`,
  d'après le diplôme le plus élevé **terminé** ; `education_in_progress` :
  `true` seulement si une formation est explicitement en cours.
- Si un champ est indécidable depuis le CV : valeur `null` + note courte —
  jamais d'invention.
- Champs optionnels pris en charge par l'adaptateur
  (`eval/private_adapter.py`) : `job` (offre explicite, prioritaire sur la
  dérivation depuis les annotations) et `expected_quality_status`
  (`OK`/`LIMITED`/`UNRELIABLE` selon la lisibilité jugée ; défaut `OK`
  signalé par le tag `quality_default_ok`).

## 5. Manifeste de réception (à créer au dépôt, lui-même dans `eval/private/`)

`eval/private/MANIFEST.md` (local, ignoré par git) : pour chaque CV —
identifiant technique, langue, type de document, consentement (oui/date),
anonymisation vérifiée (date + qui), offre de référence si applicable.
Aucun contenu de CV dans ce manifeste.

## 6. Ce qui n'est pas fait à cette étape

- Aucune évaluation n'est exécutée sur ces documents (ils n'existent pas encore).
- Aucun connecteur/chargeur n'est implémenté (le plan H2.3 prévoit l'adaptateur
  corpus externe le moment venu, sur autorisation).
- Aucune transmission : les fichiers restent sur la machine de l'opérateur.

**STOP — en attente du dépôt anonymisé et d'une autorisation d'exécution
distincte.**
