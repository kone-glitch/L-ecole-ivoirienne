# Examens blancs rédigés — lot isolé

Ne couvre que le nouvel examen blanc écrit en ligne. Préserve les QCM existants ainsi que le Grand examen et son lien WhatsApp. Aucune donnée ni ressource n’est publiée.

## Parcours intégré
- Admin → Quiz → Examens blancs rédigés. Le sujet et le corrigé enseignant ne sont pas diffusés dans Messages.
- L’annonce est visible pour tous les élèves de la classe ; participer exige un abonnement qui donne accès à la matière. Aucun achat à l’unité pour ces examens blancs.
- Le sujet s’ouvre au début de l’épreuve pour la bonne classe. Une copie expirée est figée par la base, même si l’onglet est fermé. L’administration habilitée note sur 20 après fermeture, sans publication automatique d’une correction écrite.
- Le grand examen conserve sa copie manuscrite et son lien WhatsApp, séparés du flux rédigé.

## Vérifications
Tests PostgreSQL synthétiques (PGlite) : tests/examens-rediges.test.mts.
Avant production, contrôler le parcours sur comptes synthétiques : compte gratuit annoncé mais bloqué, compte abonné de la bonne classe autorisé, autre classe refusée. Le format et l’identité de la copie sont protégés en base.
