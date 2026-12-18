# Devoirs QCM et moyennes pondérées

- Admin → Quiz, devoirs et examens → Type « Devoir (QCM) ». Le devoir reste verrouillé à la création. Le barème peut utiliser des énoncés communs et un nombre de points par question. Les règles actuelles de classe, d'offre et de limite quotidienne des quiz s'appliquent aussi aux devoirs. Les examens continuent à utiliser leur propre parcours.
- Élève → Quiz → Devoirs ; le résultat calculé par le serveur donne accès au carnet. Parent → Suivi/Carnet de notes : seules les notes visibles de l'enfant lié.
- Le quiz garde son barème sur 10 ; devoirs et examens sur 20. Dernier essai valable par épreuve ; moyenne de chaque type sur son propre barème. Le coefficient multiplie à la fois les points obtenus et le maximum de chaque type noté. Quiz 1, devoirs 2, examens blancs 2, grands examens 3. Seuls les types notés comptent. Toute note d'un ancien examen dont le type a été perdu est préservée dans l'historique et exclue du calcul.
- Grand examen : le parcours actuel reste inchangé (classe et offre, sujet à l'heure prévue, bouton de dépôt WhatsApp, note saisie puis publiée par l'administration). Cet ajout n'envoie aucun lien et n'ouvre aucune épreuve.

## Mise en service
1. Valider la migration et le code sur une base de test, avec une classe cible et une autre classe, un élève et un parent lié. Vérifier un grand examen avec notes encore masquées ; ne rien envoyer sur WhatsApp pour ce test.
2. Après autorisation, appliquer 20270228_devoirs_notes_ponderees.sql avant de publier le code. Les changements sont additifs ; ne pas supprimer les catégories si le code doit être ramené à sa version précédente.
