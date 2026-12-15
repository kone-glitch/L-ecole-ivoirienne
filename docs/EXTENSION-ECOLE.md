# Extension de L'École Ivoirienne : de la quatrième à la terminale, et les concours

Complète `docs/LEI-INTELLIGENCE.md`. Demande du propriétaire du 15/12/2026. Rien n'est appliqué en production.

## Règles à respecter

- Nom officiel : **L'École Ivoirienne**. Le BEPC et le BAC restent des services, pas l'identité du site.
- Classes : 4e, 3e, 2de, 1re et Terminale, avec leurs séries. Pas de 6e ni de 5e pour le moment.
- Hiérarchie : propriétaire, X9, LEADER, agents spécialisés. Budget IA total : 3,25 $.
- Un abonnement scolaire n'ouvre jamais les concours automatiquement.
- Tarifs, paiements, comptes et abonnements existants inchangés sans accord écrit du propriétaire.
- Rien n'est annoncé sur le site avant d'exister réellement.
- Une classe ou un concours s'ouvre sans modifier le code.

## Audit du 15/12/2026

| Sujet | État |
|---|---|
| Nom « Prépa BAC troisième » | Absent du code |
| Niveaux en base | 4e, 2de et 1re existent, sans série pour la 2de et la 1re ; toutes les séries de Terminale existent |
| Ouverture d'une classe | Filtre `exam in (BEPC, BAC)` écrit en dur dans 5 fichiers : accueil, inscription (page et action), espace parent, bibliothèque admin |
| Matières | 7 ; manquent au moins allemand, espagnol, EDHC et les matières techniques |
| Contenus | Bibliothèque vide ; 61 fiches pour l'IA, en 3e et Terminale seulement |
| Droits | Un seul niveau d'offre par élève (`current_tier`), sans notion de parcours |
| Forfaits | 8 actifs, Standard et Premium, sans distinction scolaire ou concours |
| Concours, emploi du temps, quiz, progression, notifications | À construire |
| Manifeste d'application installable | Absent |
| Textes d'accueil | Enregistrés en base : les modifier dans le code ne change pas le site |

## Étapes

1. **Identité** : nom et titre du site. Déployé.
2. **Classes administrables** : ouverture d'une classe et ajout de séries et de matières depuis l'administration, à la
   place du filtre en dur. Aucune classe nouvelle n'est ouverte automatiquement. Déployé (`/admin/classes`).
3. **Parcours** : table des parcours d'un utilisateur (scolarité ou concours), inscription par objectif, tuteur attribué
   par règle fixe. Les comptes existants reçoivent leur parcours scolaire actuel.
4. **Droits par parcours** : offres scolaire, concours et combinée. Les abonnements actuels restent scolaires, aux mêmes prix.
5. **Département des concours** : catalogue, sessions, spécialités, sources officielles, date de vérification. Statut
   officiel et disponibilité de la préparation sont deux champs séparés. Toute annonce est validée par un administrateur.
6. **Accompagnement** : emploi du temps de 3 ou 4 séances, quiz, exercices, examens blancs, corrections, progression.
7. **Accueil** : nouvelle présentation, limitée aux services réellement ouverts à cette date.
8. **Automatisation** : MERCURY, IRIS, rapports de LEADER et de X9.

## LEI Concours, lot 1 (sur la branche, non déployé)

- `20270108_lei_concours.sql` : à appliquer **avant** le code. Cinq tables nouvelles, aucune table existante modifiée.
- Le tuteur se déduit de `concours.agent_id`. Il n'est ni enregistré dans le parcours ni accepté depuis le navigateur.
- Pages : `/concours`, `/concours/[slug]`, `/inscription-candidat`, `/candidat`, `/admin/concours`, `sitemap.xml`, `robots.txt`.
- La base refuse une date, des frais, une condition ou un statut officiel sans source https ni date de vérification.
- Un candidat est un compte élève sans classe, ou un compte élève ou parent existant qui ajoute un parcours.
- L'accueil du tuteur est un texte fixe, sans appel à l'IA. Restent à construire : conversation, test de niveau, cours,
  quiz, annales, concours blancs, notifications, module payant, mesure des conversions et veille MERCURY.

## Tarifs préparés (délégués par le propriétaire le 15/12/2026)

Table `plans_parcours`, modifiable dans Offres et prix, **non achetable** avant l'étape 4. `plans` reste inchangée.

| FCFA | 1 jour | 1 semaine | 1 mois | 1 an |
|---|---|---|---|---|
| Concours Standard | 420 | 1 520 | 4 020 | 35 020 |
| Concours Premium | 720 | 2 520 | 7 020 | 60 020 |
| Combinée Standard | 620 | 2 020 | 5 520 | 48 020 |
| Combinée Premium | 1 020 | 3 520 | 9 520 | 84 020 |

## Décisions attendues du propriétaire

- Choix d'un modèle d'IA accepté pour les mineurs et accord parental, avant toute ouverture d'un tuteur LEI.
- Ordre d'ouverture des classes, selon les programmes publiés sur Clair.

## Coordination

Branche `lei-intelligence-fondation`, dans son propre dossier de travail. Une seule session à la fois sur ces fichiers.
Codex et les autres sessions évitent `lib/ia`, `app/admin/intelligence`, `app/page.tsx` et `app/inscription-eleve`
pendant ces étapes. Avant la fusion, intégrer la branche de sécurité `claude/quizzical-snyder-97567b`, qui modifie aussi
`app/eleve/tuteur/actions.ts` et `app/parent/actions.ts`.
