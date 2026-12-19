# Parcours progressif : préparation et limites
- Cette migration ne publie ni ne convertit aucune ressource existante.
- Vérifier les migrations de quiz chronométré et leur tâche de clôture avant activation.
- Pour un cours activé, garder seulement un résumé dans resources.body et stocker les trois textes intégraux dans parcours_lecons ; sinon le tuteur ou le téléchargement existant pourraient les montrer ensemble. La conversion et la date de publication effective doivent être posées de manière atomique par une action admin, pas en modifiant un cours publié à la volée.
- Le quiz doit correspondre à la classe, à la matière, au numéro et au niveau d’accès de la fiche. Préparer exactement dix questions publiées et un chrono de 600 s dans le cadre de la procédure de publication. La lecture et le démarrage par URL directe sont soumis à la même garde serveur.
- Pour une fiche Premium, enregistrer un devoir à choix dont chaque entrée privée a question, choices, bonne (indice à partir de zéro), points et corrige. Le corrigé ne sort de la base qu’après le rendu. Les exercices à démonstration libre ne doivent pas devenir des notes automatiques sans barème adapté.
- La moyenne par leçon combine la note de quiz et le devoir, avec coefficients 1 et 2. Le bulletin général, le devoir général, la découverte des fiches Standard gratuites et la génération de nouvelles questions ne sont pas modifiés par ce lot.
- La préparation réelle d'une fiche doit être testée sur une base de préversion isolée. Aucun envoi ou publication élève ne suit la compilation Vercel.
