# Paiements Jèko

Le site crée les demandes de paiement côté serveur. Après confirmation, Jèko envoie un webhook signé ; le site vérifie cette signature et active l'abonnement de l'élève associé au paiement.

Le sélecteur de paiement propose Wave, Orange Money, MTN, Moov et Djamo, tous exposés comme méthodes d'encaissement dans la Partner API Jèko. Jèko annonce aussi le paiement par carte bancaire pour son Checkout, mais le paramètre `paymentMethod` de la demande API ne documente pas de valeur `card`. Ne pas envoyer cette valeur sans confirmation de Jèko sur le flux/API à utiliser pour le compte marchand.

## Configuration requise

Définir ces variables dans `.env.local` en développement et dans les variables d'environnement de l'hébergement en production :

- `JEKO_API_KEY`
- `JEKO_API_KEY_ID`
- `JEKO_STORE_ID`
- `JEKO_WEBHOOK_SECRET`
- `SITE_URL` (origine publique HTTPS du site ; `http://localhost:3000` est accepté en développement)

Les clés API, l'identifiant du magasin et `SITE_URL` sont déjà présents dans l'environnement local actuel. Il manque `JEKO_WEBHOOK_SECRET`.

## Webhook

Dans le tableau de bord Jèko, ouvrir **Paramètres → API & Webhooks**, puis créer un webhook pour le magasin utilisé par l'application :

```text
https://<domaine-du-site>/api/webhooks/jeko
```

Copier le secret affiché à la création dans `JEKO_WEBHOOK_SECRET`. Jèko ne l'affiche qu'une fois. L'endpoint accepte `TRANSACTION_COMPLETED`, vérifie `Jeko-Signature` avec le corps brut, contrôle le magasin, le montant, la devise, la référence et le moyen de paiement, puis traite la confirmation de façon idempotente.

Le paiement reste indisponible tant que le secret ou une autre variable requise n'est pas configuré.

## Base de données

Appliquer dans l'ordre les migrations `20261217_child_specific_subscriptions.sql`, `20261218_jeko_webhook_reconciliation.sql` et `20261219_process_jeko_webhooks.sql` avant d'activer les paiements.

Jèko n'a pas d'environnement sandbox. Utiliser un magasin de test distinct avant les premiers paiements réels.
