# Refonte mobile de L’École Ivoirienne

Activée dans les vues élèves et parents par leurs mises en page existantes. Points d’entrée : `/eleve`, `/eleve/tuteur`, `/parent` et `/eleve/offres`. L’exemple interactif est à `/design/mobile` en développement ou sur un déploiement Vercel d’aperçu. Données de démonstration uniquement et aucun paiement depuis cet exemple.

## Système visuel et navigation

- Jetons CSS dans `app/mobile-system.css` : vert forêt `#0B4F3A`, doré `#C8A24A`, fond `#F7F7F4`, cartes blanches de 16 px, texte `#1A1D1B` / `#5F6662`.
- Barre fixe à cinq onglets pour l’élève. Le menu latéral existant garde toutes les rubriques secondaires. La connexion Parent passe par le compte parent distinct. Le parent voit des onglets utiles à son rôle, sans lien qui prétend lui donner accès au compte élève.
- Les pastilles filtrent la bibliothèque de la classe. « Dernière révision » reprend la dernière conversation commencée, ou propose un premier cours en l’absence d’historique. Les deux parcours ne changent jamais la classe ni les droits. WhatsApp ne s’ouvre que sur un clic de l’utilisateur et ne garantit pas une notification automatique.
- Le dialogue photo n’appelle ni la caméra, ni une API, ni un envoi WhatsApp automatique. `PhotoExerciceBientot` constitue le point de remplacement à brancher sur une future capture, une fois les permissions et les contrôles validés.

## Données et paiements

- De vrais comptes n’affichent jamais les chiffres fictifs de progression, de notes ou les prix de la maquette. Les nouveaux formats et les sélecteurs ne modifient ni les règles Supabase, ni les forfaits, ni les tokens actuels, ni les modes d’encaissement.
- Avant de proposer une nouvelle grille sur le site réel, régler séparément les forfaits, avantages, frais éventuels et textes d’offre, puis tester le paiement de bout en bout en mode test.

## PWA

- Manifeste standalone, même point d’entrée, icônes 192 et 512, variante adaptative. L’interface respecte les marges du système via `env(safe-area-inset-*)`. Aucun contenu élève ou parent n’est mis en cache par le service worker.
- Il s’agit d’une préparation PWA. Aucun APK n’est produit et aucune publication Android n’est réalisée. La validation finale d’installation s’effectue sur un appareil Android réel.

Documentation : [manifeste d’application](https://web.dev/articles/add-manifest) · [marges sûres CSS](https://developer.mozilla.org/fr/docs/Web/CSS/Reference/Values/env).
