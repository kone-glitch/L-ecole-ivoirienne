# LEI Intelligence

## État : fondation (phase 1)

Construit : routeur OpenRouter, registre des 25 agents et des modèles, budget strict, écran `/admin/intelligence`
(administrateur principal seulement).

Les 11 agents internes sont activés par `20270107_lei_agents_internes.sql` et utilisables dans
`/admin/intelligence/missions` (administrateur principal). Ils répondent une fois `OPENROUTER_API_KEY` ajoutée et les
requêtes payantes autorisées. Ils ne lisent aucune donnée du site et leurs conversations ne sont pas enregistrées.

**Les 14 tuteurs destinés aux élèves restent fermés** : aucun modèle vérifié pour les mineurs, aucun programme validé,
pas encore d'écran de conversation. Le tuteur en ligne utilise toujours `lib/gemini.ts`.

## Parcours d'une requête

1. `executerAgent()` (`lib/ia/index.ts`) est le seul point d'entrée.
2. `ai_reserve_budget` calcule le coût maximal dans la base, vérifie tous les plafonds et réserve le montant.
3. L'appel part avec `data_collection: deny`, `zdr: true` et un prix maximum égal au prix enregistré.
4. `ai_finish_usage` remplace la réservation par le coût réel.

Deux tentatives au maximum : modèle principal, puis modèle de secours.

## Règles du budget

| Règle | Valeur |
|---|---|
| Crédit / réserve protégée / utilisable | 3,25 $ / 1,00 $ / 2,25 $ |
| Enveloppes pédagogie / administration / tests | 1,50 $ / 0,50 $ / 0,25 $ |
| Maximum par requête | 0,01 $ |
| Maximum par utilisateur et par jour | 0,02 $ |
| Maximum par agent et par jour | 0,05 $ |

- Coût inconnu (coupure, réponse sans coût) : toute la réservation est comptée.
- Coût réel supérieur à la réservation : arrêt automatique de toutes les requêtes payantes.
- Crédit et réserve ne se modifient que par une migration.
- Le plafond de la clé, réglé chez le fournisseur, reste la seconde barrière indispensable.

## Noms des modèles

| Nom LEI | Identifiant technique |
|---|---|
| LEI Éclair | qwen/qwen3.7-flash |
| LEI Savoir | qwen/qwen4-35b-a3b |
| LEI Plume | mistralai/mistral-small-3.2-24b-instruct |
| LEI Regard | mistralai/ministral-8b-2512 |
| LEI Éco | mistralai/mistral-nemo |
| LEI Logique | deepseek/deepseek-v4-flash-0731 |

Noms modifiables dans l'administration. Ne pas les présenter comme des modèles créés ou entraînés par l'école.

## Modèles selon l'abonnement (règle du propriétaire, 15/12/2026)

Les tuteurs utilisent les modèles de l'offre de l'élève (`ai_tier_models`), vérifiés dans `ai_reserve_budget`.
Les agents internes gardent leur propre modèle (`ai_agents.primary_model`).

| Offre | Principal | Secours |
|---|---|---|
| Gratuit | LEI Éco | LEI Éclair |
| Standard | LEI Plume | LEI Savoir |
| Premium | LEI Logique | LEI Regard |

Répartition de départ faite selon le prix et les capacités annoncées, sans comparaison réelle de qualité. Elle ne lève
pas le contrôle « public mineur » : un modèle non vérifié reste bloqué dans toutes les offres.

## Public mineur

- Gemini est refusé par la base : ses conditions excluent les services destinés aux moins de 18 ans.
- Un agent destiné aux élèves ne peut utiliser qu'un modèle marqué « vérifié pour un public mineur », preuve à l'appui.
- Aucun modèle n'est marqué ainsi à la livraison.
- `ai_usage` ne contient aucun texte d'élève. L'identifiant de l'élève n'est pas transmis au fournisseur.

## Hiérarchie

Propriétaire, puis X9, puis LEADER, puis les 23 agents spécialisés (`ai_agents.supervisor_id`, non modifiable
depuis le site). Premier lot à construire (`first_wave`) : X9, LEADER, ATHENA, VICTOR, EDUCA, MERCURY, IRIS.
La hiérarchie est enregistrée ; la délégation entre agents n'existe pas encore.

## Périmètre pédagogique (règle prioritaire du propriétaire, 15/12/2026)

Un tuteur ne répond qu'aux leçons du programme de l'élève. `repondreEleve()` (`lib/ia/index.ts`) est le seul chemin ;
le routeur refuse (`perimetre_requis`) tout agent destiné aux élèves appelé autrement, délégations et images comprises.

1. Contrôle sans IA (`controler`) : protection de l'élève, contournement, mots des leçons validées.
2. Doute : classement en un mot par le modèle. Toute réponse inattendue donne une demande de précision.
3. Réponse limitée à la leçon trouvée.
4. Vérification de la réponse avant affichage. Non conforme : jamais affichée, non décomptée à l'élève.

- Messages de refus prédéfinis : `MESSAGES` dans `lib/ia/perimetre.ts`. Les deux premiers sont imposés par le propriétaire.
- Programme : `chapters` (leçons, `validated_at` et `source_url` officielle obligatoires) et `level_subjects` (matières).
  Sans leçon validée pour sa classe, l'élève n'obtient aucune réponse.
- Une notion d'une classe précédente est refusée si elle n'est pas dans le programme de la classe.
- Suivi sans texte d'élève : `ai_scope_refusals`, affiché dans `/admin/intelligence`.
- Les étapes 2 et 4 reposent sur un modèle : elles réduisent le risque sans le supprimer. À mesurer sur des questions
  réelles avant toute ouverture.
- Le tuteur en ligne (`lib/gemini.ts`) n'applique pas encore cette règle.
- Parcours de concours et enseignement supérieur : aucun programme enregistré, donc aucune réponse.

Import : le propriétaire publie les programmes sur Clair, dans `programmes.json` (liste de `classe`, `matiere`, `lecon`,
`mots_cles`, `source`). `/admin/intelligence/programmes` lit ce fichier, montre les différences et valide par classe et
matière. Une erreur dans le fichier refuse tout l'import. Une nouvelle lecture ne change jamais un programme validé.

Source officielle repérée : programmes éducatifs de la DPFC, par classe et série (https://dpfc-ci.net).

## Accès selon l'abonnement

| Offre minimale au départ | Agents |
|---|---|
| Gratuit (tuteurs principaux) | ATHENA, ORION, VICTOR, EDUCA, NAYA, AUGUSTE, TITAN, SPARTAN, SOPHIA, JUSTIN |
| Standard (spécialistes) | NEWTON, SOFIA, HERMES |
| Premium | NOVA |

- Une offre ouvre aussi les agents des offres inférieures. Réglage dans `/admin/intelligence`.
- La limite quotidienne est `tier_limits.ai_questions_per_day`, commune à tous les agents élèves et vérifiée sous verrou.
- X9, LEADER, MERCURY et le département administratif restent réservés à l'administration, quelle que soit l'offre.
- Lors du remplacement du tuteur actuel, ne pas appeler aussi `consume_ai_question` : la question serait comptée deux fois.
- Les pages d'offres ne doivent annoncer un agent qu'une fois celui-ci en service.

## Règles des agents

- Règles de sécurité communes : `lib/ia/regles.ts`, toujours envoyées en premier, non modifiables dans l'administration.
- Règles de mission : `ai_agents.rules`, modifiables dans `/admin/intelligence`, 2 000 caractères au maximum.
- Ces règles guident le modèle sans garantir son obéissance : tester les réponses sensibles avant toute ouverture.

## Accord parental (facultatif, désactivé)

Choix du propriétaire le 15/12/2026 : l'élève utilise les agents sans validation de son parent. Le réglage
`ai_budget_control.parental_consent_required` vaut donc `false`, et la page parent est masquée.

**Point non résolu :** les conditions de Mistral exigent l'accord valable d'un parent pour les mineurs. Seule existe la
case cochée par l'élève à l'inscription, non conservée. Ne pas marquer LEI Regard « vérifié pour un public mineur »
sans réponse d'un juriste ou de l'hébergeur.

Fonctionnement si le réglage est activé :


- Le parent donne ou retire son accord sur `/parent/accord-ia`, pour chaque enfant lié à son compte.
- `ai_reserve_budget` refuse toute requête d'un agent destiné aux élèves sans accord valable.
- L'accord cesse d'être valable s'il est retiré, si l'élève change de parent ou si le texte change de version.
- Date, version et retrait sont conservés dans `ai_parental_consents`.
- Le texte actuel ne couvre pas les photos : une nouvelle version est obligatoire avant d'ouvrir le scanner de devoirs.
- Le texte (`lib/ia/accord.ts`) est un projet à faire relire par un juriste avant la mise en service.
- Limites : rien ne prouve qu'un compte « parent » appartient à un adulte ; un élève majeur a aussi besoin d'un parent lié.

## Mise en service (avec l'accord du propriétaire)

1. Appliquer `20270101_lei_intelligence_fondation.sql`, `20270103_lei_perimetre_pedagogique.sql`, puis `20270104_lei_import_programmes.sql`.
2. Ajouter `OPENROUTER_API_KEY` sur le serveur, avec un plafond de 2,25 $ sur la clé.
3. Construire et tester un agent, puis passer `ready` à vrai dans une migration.

## Tests

`npm test` : base Postgres en mémoire et fournisseur simulé. Aucun appel réseau ni dépense.

Non couverts : appel OpenRouter réel, disponibilité des modèles avec `zdr`, désactivation du raisonnement,
deux connexions réellement simultanées (la base de test n'en accepte qu'une), application sur la base réelle.

## Pas encore fait

Missions, délégation, validations, tâches programmées, mémoire, images, création et activation d'un agent
depuis l'écran, attribution d'un tuteur à un élève, catalogue des concours, graphiques d'historique.

## Modèles et public mineur : vérification du 15/12/2026

Lecture des conditions publiques, sans valeur d'avis juridique.

| Nom LEI | Hébergeur sans conservation, au prix enregistré | Conclusion |
|---|---|---|
| LEI Regard | Mistral | Possible, avec l'accord du parent ou tuteur |
| LEI Plume, LEI Éco, LEI Logique | DeepInfra (et io.net pour LEI Éco) | À écarter sans accord écrit de l'hébergeur |
| LEI Savoir | Aucun à ce prix | À écarter en l'état |
| LEI Éclair | Aucun | À écarter en l'état |

- Mistral ([conditions commerciales](https://legal.mistral.ai/terms/commercial-terms-of-service), article 2.2) : pas de mineurs sans
  accord valable d'un parent ou tuteur ; aucune donnée personnelle d'enfants de moins de 13 ans ou sous l'âge légal du
  consentement numérique ; restrictions équivalentes à imposer aux utilisateurs. Responsabilité non plafonnée en cas de manquement.
- DeepInfra ([confidentialité](https://deepinfra.com/privacy)) : services non destinés aux moins de 18 ans, portée ambiguë.
- io.net : conditions illisibles automatiquement, non vérifiées.
- OpenRouter ([conditions](https://openrouter.ai/terms)) : titulaire du compte majeur ; aucune limite d'âge trouvée pour les
  clients d'une application ; les conditions de chaque modèle s'appliquent aussi.

À faire avant d'ouvrir un agent aux élèves : recueillir et conserver l'accord du parent (fait, voir « Accord parental »), publier une page de
confidentialité, imposer l'hébergeur Mistral dans les requêtes, faire confirmer l'âge légal en Côte d'Ivoire.
