# Cours de Clair dans la base de connaissances

État : construit sur la branche `lei-intelligence-fondation`, non déployé. Appliquer `20270111_cours_clair.sql`
**avant** le code.

## Parcours

1. Les cours gratuits sont publiés sur Clair dans `cours.json`. Clair est public : un contenu payant y est refusé.
2. Les contenus Standard et Premium sont envoyés par fichier, au même format.
3. `/admin/connaissances/clair` (administrateur principal) montre chaque leçon, son texte et son état.
4. Une leçon validée est copiée dans `ai_knowledge`, une fois par classe. Le tuteur utilise cette copie, même si Clair
   est arrêté. Une modification sur Clair n'a aucun effet avant une nouvelle validation.

Tant qu'une question ne trouve aucune leçon validée, le tuteur lit encore directement la page de Clair
(`lib/clair-knowledge.ts`). À retirer quand toutes les leçons seront validées.

## Format

```json
[
  {
    "id": "3e-maths-thales",
    "classes": ["3EME"],
    "matiere": "maths",
    "chapitre": "Géométrie",
    "titre": "Théorème de Thalès",
    "type": "cours",
    "offre": "gratuit",
    "mots_cles": ["thalès", "parallèles"],
    "contenu": "Texte de la leçon, 30 à 5 000 caractères.",
    "source": "Nom de l'auteur ou programme officiel"
  }
]
```

- Pour un concours, remplacer `classes` par `"concours": ["infas"]`. Une leçon a une seule zone, jamais les deux.
- `id` ne doit jamais changer : il relie la leçon à sa version validée.
- `type` : `cours`, `methode`, `formule`, `exercice`, `erreurs`. `offre` : `gratuit`, `standard`, `premium`.
- Codes des classes et des matières : `/admin/classes`.
- Une seule erreur refuse tout le fichier.

## Recherche du tuteur

`search_knowledge_for_tier` garde sa signature et ses droits. Elle ignore les mots généraux (« explique », « cours »),
donne plus de poids aux mots rares et aux titres, et accepte les questions sans accents.

## Zones : qui fait quoi

L'endroit désigne l'agent et les cours. Rien n'est accepté depuis le navigateur. Écran : `/admin/intelligence/zones`.

| Endroit | Agent | Cours fournis |
|---|---|---|
| École, toutes matières | ATHENA | Classe de l'élève |
| École, une matière | Spécialiste de `special_agents` si l'offre ou un abonnement spécial l'ouvre, sinon ATHENA | Classe de l'élève, cette matière |
| Orientation entre concours | VICTOR | Aucun |
| Un concours rejoint | Tuteur de `concours.agent_id` | Ce concours |
| Enseignement supérieur, orientation | ORION, NOVA : à construire | Aucun |
| Administration | Agents internes, par missions | Aucun |

- `lei_aiguiller` donne l'agent, `lei_cours` donne ses cours. Sans droit d'accès : ni agent, ni cours.
- Un cours de concours n'est validé que si sa matière figure dans `concours_matieres`, donc après vérification de la
  source officielle.
- Le tuteur en ligne utilise déjà `lei_cours` pour la zone scolaire. La conversation des autres agents reste à brancher :
  elle devra appeler ces deux fonctions.
