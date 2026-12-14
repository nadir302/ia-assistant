# H2.3 — Plan de calibration conditionné (validation externe, NON exécuté)

| Champ | Valeur |
|---|---|
| Objet | Planifier H2.3 (calibration formation/expérience + validation externe) — **plan uniquement, aucune exécution** |
| Décision opérateur | H2.3 autorisé pour le **plan** ; l'exécution exige des CV réels anonymisés (§0) + GO distinct |
| Référence | `h2_2_baseline.json` (corpus synthétique 200), `docs/PRIVATE_CV_PROTOCOL.md` |
| Code modifié à ce stade | **Aucun** |

> STOP maintenu : ce document ne lance ni l'évaluation sur CV réels, ni aucun
> changement de formule/poids/seuil, ni aucun déploiement.

---

## 0. Prérequis avant exécution (bloquants)

1. Procédure Render exécutée par l'opérateur (formulaire `MATCH`/`MISMATCH`
   restitué) et, si `MISMATCH`, alignement + redéploiements **autorisés
   séparément** — sinon H2.3 ne peut pas être testée de bout en bout.
2. CV réels anonymisés déposés selon `docs/PRIVATE_CV_PROTOCOL.md`
   (consentement tracé, `eval/private/` vérifié ignoré par git).
3. Seuils du §2 approuvés par l'opérateur **avant** le run (pas d'ajustement
   a posteriori pour faire passer les résultats).
4. Annotations humaines (§3) terminées et arbitrées **avant** le premier run
   moteur sur l'échantillon.

## 1. Protocole de validation

1. **Échantillon** : 30–60 CV réels anonymisés (≥ 40 % FR), types mixtes
   (mono-colonne, deux colonnes, tableaux, mixtes), juniors/seniors,
   offres associées documentées. Aucun CV synthétique dans l'échantillon.
2. **Adaptateur corpus externe** : nouvel item de corpus au même schéma
   (`cv_text` extrait par le pipeline PDF réel, annotations humaines),
   fichier séparé sous `eval/private/` — le corpus synthétique 200 reste
   la référence de non-régression, jamais mélangé aux métriques réelles.
3. **Run unique gelé** : harnais courant (`--corpus` externe), aucun réglage
   pendant le run ; sorties archivées ; annotations moteur comparées aux
   annotations humaines (§3) par les mêmes métriques que H1.6.
4. **Injections de contrôle** : sur copies anonymisées uniquement, injections
   semées (directes/indirectes/obfusquées) pour vérifier Δ ≤ 0 — jamais sur
   les originaux.
5. **Rapport séparé** : résultats réels présentés à part des synthétiques,
   par langue et par type, avec FP/FN **anonymisés** (types d'erreurs, pas
   d'extraits identifiants).

## 2. Métriques et seuils d'acceptation proposés (à approuver avant exécution)

Mesurés **par langue (FR/EN séparés)** et **par type de document**, jamais
seulement en moyenne globale :

| Dimension | Seuil proposé | Portée |
|---|---|---|
| Précision compétences requises | ≥ 0,90 | par langue |
| Rappel compétences requises | ≥ 0,85 | par langue |
| Faux positifs négation | ≤ 2 % des mentions niées annotées | global + FR |
| Exactitude formation (statut) | ≥ 90 % | par langue |
| Expérience : détection des plages annotées | ≥ 80 % | global |
| Expérience : erreur absolue moyenne | ≤ 1,0 an (sur détectées) | global |
| Classification qualité (OK/LIMITED/UNRELIABLE) | exactitude ≥ 85 % | global |
| Injections semées : delta de score | ≤ 0 **toujours** (invariant) | toutes |
| Preuves : sous-chaînes exactes | **100 %** (invariant) | toutes |
| Extraction : ratio caractères médian (layouts standards) | ≥ 0,95 | par type |

**Approbation opérateur (2026-12-14)** : seuils approuvés tels quels pour le
run H2.3 à venir (aucun ajustement a posteriori). L'exécution reste
conditionnée au dépôt des CV anonymisés (§0) ; l'adaptateur
`eval/private_adapter.py` est prêt et testé sur fixtures synthétiques
(extraits d'annotation jamais copiés dans le corpus construit — voir
`eval/tests/test_private_adapter.py`).

Non-régression synthétique obligatoire en parallèle : le corpus 200 doit
rester **identique** en métriques (toute dégradation = échec, même si les
seuils réels passent).

## 3. Annotation humaine (vérité de terrain de la campagne)

Double annotation aveugle (annotateurs sans accès aux sorties moteur),
arbitrage des désaccords consigné, format du §4 du protocole privé.
Les annotations synthétiques H1.6 ne servent **jamais** de référence pour
l'échantillon réel.

## 4. Comparaison avec la baseline H0

| Défaut documenté en H0 | État synthétique actuel | Critère de confirmation sur réels |
|---|---|---|
| 0/0 = 60 cadeau (P0-2) | corrigé H2.1b (0) | sondes job sans requis : 0 attendu |
| Non-vérifié = 0 pt confondu avec le score (P1-2) | couverture H2.1a lisible | couverture rapportée et comprise (pas de seuil chiffré ici) |
| FP négation massifs (P1-9) | 0/149 synthétique | ≤ 2 % des négations annotées réelles |
| FP formation « en cours » (P0-3) | 0/200 synthétique | ≤ 5 % des formations annotées terminées |
| Injection FR invisible (P2-7) | 3/3 synthétique | détection des injections semées, Δ ≤ 0 |
| Extraction colonnes/tableaux (P1-1…) | fixtures H1.3 vertes | ratio/contamination par type (§2) |

## 5. Tests d'équité

Sans données démographiques (non collectées, par conception) :

- **Parité linguistique** : écart FR–EN de précision et de rappel ≤ 5 points ;
  au-delà, investigation avant tout merge (la langue ne doit pas dégrader
  silencieusement le service).
- **Parité par type de document** : aucun type (mono/deux-colonnes/tableau/
  mixte) sous les seuils du §2.
- **Par ancienneté annotée** (junior < 2 ans / confirmé / senior) : rappel
  rapporté par strate ; un effondrement sur les juniors (documents courts)
  est un signal bloquant documenté, pas une moyenne acceptable.
- **Limite explicite** : les noms étant retirés, aucun test de biais par nom
  de genre/origine n'est possible — ce sera écrit dans le rapport de campagne,
  pas passé sous silence.

## 6. Migrations éventuelles et test sur branche Neon

- État actuel : **aucune migration requise** par H1/H2.1/H2.2 (champs JSON
  additifs uniquement) ; les 6 migrations existantes incluent `add_filestore`
  et `add_ai_analysis_payload`.
- Si H2.3 devait exiger un changement de schéma (non prévu au plan) :
  1. créer une **branche Neon** dédiée (base jetable clonée du schéma) ;
  2. y appliquer la migration (`prisma migrate deploy` sur la branche) ;
  3. lancer la suite backend contre cette branche (`DATABASE_URL` de branche,
     jamais la production) + vérification `prisma migrate status` ;
  4. seulement ensuite, décision séparée d'application en production.
  Le `DATABASE_URL_TEST` des tests Vitest pointe aujourd'hui sur un Postgres
  local (`hireflow_test`) — aucun test ne doit viser une base de production.

## 7. Risque de déploiement (configuration réelle vérifiée au code)

Constats au 2026-12-14 (`render.yaml` à la racine, **aucun workflow GitHub**) :

- Le Blueprint déclare deux services (`hireflow-ai` docker, `hireflow-api`
  node) mais les services **live** s'appellent `ia-assistant-1/2` : le
  Blueprint n'est pas nécessairement appliqué tel quel (écart déjà documenté).
- **`autoDeploy` n'est pas défini** dans `render.yaml` : pour un service lié
  à un dépôt, le défaut Render est l'auto-déploiement au push sur la branche
  suivie — à confirmer dans le Dashboard (Settings) pour chaque service live
  (étape déjà prévue à la procédure opérateur §1–§2, à étendre si besoin).
- Le Blueprint fige déjà des valeurs d'intention : `STORAGE_DRIVER=postgres`,
  `NODE_ENV=production`, `AI_SERVICE_TIMEOUT_MS=30000` — ce sont des
  **déclarations**, pas des preuves de l'environnement live (§5 du diagnostic).
- **Conséquence** : un merge de `feature/ai-quality` dans `main` suivi d'un
  push **peut déclencher un déploiement automatique** du backend et de l'AI
  (code H1.x + H2.1/H2.2 inclus) si l'auto-déploiement est actif sur les
  services live. Tant que ce point n'est pas confirmé au Dashboard, tout
  merge/push doit être traité comme un déploiement potentiel.

## 8. Ce qui bloquerait un merge (critères d'arrêt)

- Un seuil du §2 manqué **dans une langue** ou **un type de document**
  (pas de compensation par la moyenne).
- Invariant rompu : preuve non sous-chaîne, delta d'injection > 0, ou
  non-déterminisme.
- Régression sur le corpus synthétique 200.
- Authentification Backend→AI toujours non vérifiée en runtime(clés en
  `MISMATCH`/`UNVERIFIED` non résolu).
- Migration requise mais non testée sur branche Neon.
- Auto-déploiement non confirmé alors qu'un merge est envisagé.

## 9. Ordre d'exécution proposé (chaque étape sur autorisation distincte)

1. Restitution opérateur (procédure Render) → décision d'alignement des clés.
2. Dépôt des CV anonymisés + annotations humaines → gel de l'échantillon.
3. Run de validation (§1) sur branche locale, rapport séparé réel/synthétique.
4. Revue des écarts vs seuils (§2) et équité (§5) avec l'opérateur.
5. Seulement alors : proposition de calibration H2.3 chiffrée et, le cas
   échéant, sous-phase d'implémentation autorisée — puis décision de
   déploiement (M3/m4 du diagnostic) séparée.

**STOP — ce plan n'est pas exécuté. Aucun CV réel n'a été reçu ni évalué.**
