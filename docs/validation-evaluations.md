# Vérification ensemble avant mise en ligne

Aucune donnée de production ne doit être modifiée pendant cette vérification. Utiliser uniquement des comptes fictifs dans une base de test. Aucun paiement réel, aucun message WhatsApp envoyé.

1. **Élève de 3e** : commencer un quiz programmé, répondre à un QCM et à une question écrite courte, quitter la page, revenir. Le temps ne doit pas se réinitialiser. Sans retour, la base clôture la tentative avec les réponses déjà sauvegardées, calcule une seule note sur 10 et affiche le corrigé. Une tentative jamais commencée n’a pas de note. Vérifier que le lien vers le tuteur ne transmet que la copie de cet élève.
2. **Devoir et examen blanc rédigé** : la formule payante appropriée ou LEI Spécial valide pour la matière permet de participer, sans achat à l’unité. Un compte gratuit de la classe reçoit l’annonce mais ne peut ouvrir le sujet. Le blanc peut être rédigé en ligne, puis noté sur 20 dans l’admin.
3. **Grand examen** : 200 FCFA à l’unité pour un élève de la bonne classe, quel que soit son abonnement. Vérifier uniquement en mode test (succès, attente, échec et autre classe). Le sujet et le bouton WhatsApp restent barrés avant l’heure et tant que le serveur n’a pas confirmé ce paiement. Une transaction de test n’ouvre jamais un examen en production. Les éditions historiques ne sont pas retarifées.
4. **Moyennes** : quiz sur 10, devoir et examens sur 20. Le coefficient multiplie les points **et** le barème : quiz 1, devoir 2, blanc 2, grand 3. Exemple : 8/10 et 15/20 au devoir donnent 38/50. Un parent lié doit voir le même calcul ; la catégorie sans note n’est pas comptée.
5. **Admin → Utilisateurs → Élèves par classe** : ouvrir successivement 3e puis Terminale D. Les listes ne se mélangent pas. Gratuit, Standard et Premium restent dans la même liste de classe. Le statut reflète les droits actifs, sans modifier l’abonnement.
6. **Messages** : publier uniquement un événement de test. Les élèves de sa classe, gratuits compris, reçoivent l’annonce du devoir ou examen sans sujet ni lien WhatsApp. Une autre classe ne reçoit pas cette annonce.

## Avant production
- Rejouer les migrations 20270228, 20270301, 20270302 et 20270304 dans cet ordre sur la base de test ; ne pas fusionner le code avant que les colonnes et fonctions existent.
- Vérifier le mécanisme de fermeture des quiz (pg_cron) et le statut des anciens quiz. Ils ne sont pas tous convertis automatiquement : activer le chrono et renseigner les dates si nécessaire. Le parcours ne bloque pas le quiz en fonction d’une confirmation de lecture du cours.
- Confirmer la disponibilité du compte SasPay, les frais du compte marchand et le fonctionnement de la vérification en mode test. Le règlement réel à l’unité reste désactivé tant que le paramétrage dédié n’est pas explicitement activé.
- Garder séparée la refonte de l’accueil : aucune migration n’est requise pour cette seule interface. Ne mettre en ligne qu’après validation de Kone.
