# Synchronisation L'École Ivoirienne et Clair

État : construit, non publié. Ordre : `20270114_clair_consultations.sql`, puis le code de l'École, puis les fichiers de Clair.

## École vers Clair
`GET /api/clair/catalogue` : classes, séries, matières, concours, spécialités, lien du programme, offres, droits et disponibilités.
Lu en direct dans la base, gardé environ une minute. Aucun prix, paiement, compte, agent ou identifiant interne.
Sur Clair, `synchro.js` affiche ce catalogue. Une catégorie ajoutée dans l'administration y apparaît sans republier Clair.

## Clair vers les tuteurs
Voir `COURS-CLAIR.md`. Leçon validée d'abord (`ai_knowledge`, réservée au serveur, limitée à la classe et à l'offre), page publique ensuite.
`clair_noter` compte les consultations par jour, agent, classe et offre. Ni élève, ni question.

## Administration
`/admin/clair` : état, écarts entre les deux sites, leçons à valider, consultations, accès aux réglages.

## Limite connue
Clair est un site statique public : ses contenus Standard et Premium (page, quiz et sujets de `app.js`) sont lisibles par tous.
Avant de les retirer : envoyer leur copie par fichier, la valider, vérifier que le tuteur la trouve.
