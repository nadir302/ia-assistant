# Squelettes d'annotation H2.3 — mode d'emploi opérateur

Pour chaque CV réel anonymisé déposé dans `eval/private/`, l'évaluateur a
besoin d'un fichier d'annotation JSON portant le **même nom de base** que le
CV (`cv_001.pdf` → `cv_001.annotation.json`). Trois squelettes pré-remplis
sont fournis pour les offres de test courantes ; tu n'as qu'à indiquer
présent/absent, les années pertinentes et le niveau d'études.

## 1. Renommer le fichier déposé (nom technique, sans nom réel)

Le protocole (`docs/PRIVATE_CV_PROTOCOL.md` §3) exige un nom technique type
`cv_001.pdf`. Dans PowerShell, depuis n'importe quel dossier :

```powershell
Move-Item "C:\Users\PC WIN 10\Desktop\cv\eval\private\<nom-actuel-du-fichier>.pdf" `
          "C:\Users\PC WIN 10\Desktop\cv\eval\private\cv_001.pdf"
```

Vérifie ensuite que le fichier n'apparaît pas dans `git status`
(il est ignoré par `eval/.gitignore` : `private/`).

## 2. Choisir le squelette adapté à l'offre visée

| Fichier | Offre | Compétences requises pré-remplies |
|---|---|---|
| `cv_frontend.annotation.json` | Développeur Frontend | javascript, typescript, react, html, css, git (+ préférées : vue, tailwind css, figma, jest) |
| `cv_backend.annotation.json` | Développeur Backend | python, sql, postgresql, rest api, git (+ préférées : flask, docker, redis, linux) |
| `cv_maintenance.annotation.json` | Technicien de maintenance | linux, windows, hardware, réseaux (+ préférées : git, communication, agile) |

Copie le squelette choisi en `eval/private/cv_001.annotation.json`
(même nom de base que le CV renommé), puis ajuste **`id`** si tu déposes
plusieurs CV (`eval_private_001`, `eval_private_002`, …).

## 3. Remplir (5 minutes par CV)

Pour **chaque** compétence de `skills_present` :

- si le CV la démontre : garde l'entrée et remplace `excerpt` par un
  **extrait court du CV, 80 caractères maximum** ;
- sinon : **supprime l'entrée** de `skills_present` et ajoute le nom de la
  compétence dans `skills_absent` ;
- si le CV dit explicitement ne pas l'avoir (« aucune expérience en… ») :
  mets-la dans `skills_negated` à la place.

Puis remplace :

- `relevant_years` : années d'expérience pertinente pour l'offre (entier) ;
- `education_level` : `none | bac+2 | licence | master | doctorat | autre`
  (diplôme le plus élevé **terminé**) ;
- `education_in_progress` : `true` seulement si une formation est
  explicitement en cours ;
- `consent` : `true` (avec accord de la personne ;
  voir `MANIFEST_TEMPLATE.md`).

Ajuste aussi `job.education_requirement`/`experience_level` si l'offre
réelle diffère du squelette (le champ `job` explicite prime sur la
dérivation automatique). Les compétences hors taxonomie du moteur
(maintenance : windows, hardware, réseaux) sont comparées littéralement.

## 4. Manifeste

Copie `MANIFEST_TEMPLATE.md` en `eval/private/MANIFEST.md` et remplis une
ligne par CV (identifiant, langue, consentement, anonymisation vérifiée
par toi + date, offre de référence). Aucun contenu de CV dans le manifeste.

## 5. Ensuite

Dis simplement « annotation prête » : l'évaluation H2.3 est relancée
(adaptateur + harnais) et seuls des **comptages agrégés** sont rapportés
(précision/rappel par langue, éducation, expérience, qualité, preuves) —
aucun contenu de CV n'est lu, affiché ou copié dans les rapports.
