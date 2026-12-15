# LEI Prépa Concours : catalogue et ouverture d'une préparation

Migration : `20270112_catalogue_prepa.sql`, à appliquer **avant** le code (après 20270111).

## Quatre statuts séparés
- **Concours officiel** : sessions, dates et frais, toujours avec source et date de vérification.
- **Préparation LEI** : `prepa_ouverte`, accord final de l'administrateur.
- **Ressources** : une leçon validée et active pour chaque matière du concours.
- **Tuteur** : agent spécialisé construit (`ready`, changé seulement par une migration) et activé. VICTOR coordonne et ne compte pas.

`prepa_etats()` recalcule tout à chaque lecture. Une condition perdue reverrouille la préparation : plus d'inscription
(`concours_rejoindre` répond `indisponible`) et plus de vente par matière (`special_matieres` ne renvoie rien).
Les parcours déjà commencés et les abonnements déjà payés ne sont pas supprimés.

## Ouvrir une préparation
Administration → Prépa Concours : source, épreuves, matières (LEI Spécial), leçons (Connaissances IA), « Valider le programme », puis « Ouvrir ».
Modifier les épreuves ou le lien du programme annule la validation.

## MERCURY
« Contrôler toutes les sources » relit les pages officielles enregistrées et montre les lignes nouvelles. Aucun crédit IA, aucune fiche modifiée.
Il ne découvre pas seul un concours absent du catalogue : il faut ajouter la fiche et sa source.

## Recensement du 15 décembre 2026
19 fiches publiées. La Police nationale est la seule sans page officielle vérifiée.
Non publiées, à vérifier : ENCA (aucun établissement trouvé sous ce sigle), INFS, INJS, INFPA, ARSTM, ISTC Polytechnique.
