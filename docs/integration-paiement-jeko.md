# Paiements Jèko (ancienne intégration)

Le endpoint `/api/webhooks/jeko` reste disponible pour traiter les demandes Jèko encore en attente. Les nouveaux paiements sont créés via SasPay.

## Variables requises pour les demandes Jèko en attente

- `JEKO_API_KEY`
- `JEKO_API_KEY_ID`
- `JEKO_STORE_ID`
- `JEKO_WEBHOOK_SECRET`
- `SITE_URL`

Ne pas supprimer les clés Jèko tant qu'il existe des demandes Jèko en attente qui doivent être rapprochées.

## Webhook historique

L'endpoint historique est `https://<domaine-du-site>/api/webhooks/jeko`. Le webhook vérifie la signature Jèko, l'identifiant du magasin, le montant, la devise et la référence avant d'activer un abonnement.

Les migrations historiques Jèko sont `20261217_child_specific_subscriptions.sql`, `20261218_jeko_webhook_reconciliation.sql` et `20261219_process_jeko_webhooks.sql`.
