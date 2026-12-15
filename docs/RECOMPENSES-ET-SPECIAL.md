# Récompenses et LEI Spécial

État : construit sur la branche `lei-intelligence-fondation`, non déployé. Appliquer
`20270109_recompenses_special.sql` **avant** le code.

## Audit du 15/12/2026

| Sujet | Existant | Choix |
|---|---|---|
| Parrainage | Code, lien, commissions, solde, retraits manuels ; actif en production (15 % Standard, 19,5 % Premium, délai 0 jour) | Conservé et ouvert aux candidats |
| Retraits | Demandes ouvertes en production, envoi manuel | Fermés par la migration |
| Paiements | Un paiement correspond à un forfait `plans` | Ajout de `credit_xof` et `special` |
| Droits | `current_tier`, un niveau par compte | Inchangé ; LEI Spécial est séparé |
| Matières par classe | `level_subjects` vide en production | À remplir dans `/admin/classes` |

## Règles

- Prix : `special_prix` choisit le tarif le plus précis, `special_devis` calcule, `special_commander` fige le devis.
  Le navigateur n'envoie que le parcours, les matières, les formules et le total affiché.
- Solde : les gains viennent de `referral_commissions`, les dépenses de `referral_payouts`. Un crédit engagé dans un
  paiement est réservé tant que ce paiement est en attente, puis consommé une fois ou rendu.
- Si un paiement déclaré échoué est confirmé très tard, le client est servi. Son crédit peut alors avoir été réutilisé :
  le solde interne passe sous zéro, s'affiche à 0 et bloque toute dépense jusqu'à compensation.
- Statuts : en attente (délai), disponible, utilisée, retirée, annulée. Une commission n'existe qu'après paiement
  confirmé, ce qui correspond au statut « validée » demandé.
- Agent : `special_agents` par matière, sinon le tuteur principal. Rien n'est accepté depuis le navigateur.
- Expiration : calculée à la date. Rien n'est effacé ; un renouvellement s'ajoute à la suite.

## Reste à construire

Séances, cours, exercices, quiz, notes, bilans et conversation spécialisés ; application du quota `questions_jour` dans
la conversation ; abonnement spécial payé par un parent pour son enfant ; notifications ; contrôle d'identité et
décaissement réel ; lecture de ces données par MIDAS, NEXUS, DATA, LEADER et X9 ; niveaux autres que la classe.
