# Répartition du travail de l’équipe

Cette répartition décrit la reprise du worktree `lei-intelligence` de L’École Ivoirienne.

| Responsable | Périmètre | Vérification |
| --- | --- | --- |
| `espace_eleve` | Espace élève, bibliothèque, quiz, cours et téléchargements | Classement par matière et leçon, affichage des contenus disponibles |
| `inscription_offres` | Inscription et abonnements Spécial | Cohérence entre matières, formules, prix affichés et devis serveur |
| `catalogue_sql` | Migration des séries, leçons et tarifs | Tests PostgreSQL en mémoire et conservation des données existantes |
| `root` | Administration et coordination | Couverture des contenus, tests d’intégration et compilation |

Chaque responsable conserve les modifications déjà présentes et intervient dans son périmètre. La coordination vérifie les contrats partagés et rassemble les résultats. Cette reprise ne lance aucune migration réelle, aucun paiement et aucun déploiement.
