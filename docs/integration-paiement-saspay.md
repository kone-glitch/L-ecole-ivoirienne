# Paiements SasPay

Le site crée une session de checkout SasPay depuis le serveur puis redirige le client vers le checkout hébergé. Le retour navigateur ne suffit pas à confirmer un paiement : le serveur relit la session, vérifie le statut de la transaction auprès de SasPay, puis contrôle le montant et la devise avant d'activer l'abonnement.

## Prérequis du compte

- Le marchand de production doit terminer le KYC et être activé.
- Créer une clé API avec le scope `PAYIN`.
- Les comptes et clés sandbox sont séparés de la production.
- La production utilise `https://api.saspay.me`; le sandbox utilise `https://sandbox-api.saspay.me`. Le mode est choisi par l'hôte, pas seulement par le préfixe de la clé.
- En sandbox, la page de règlement est toujours sur `sandbox-checkout.saspay.me` ([documentation sandbox](https://docs.saspay.me/sandbox.md)) : tout autre hôte est refusé. En production, les sous-domaines de `saspay.me` restent acceptés, sauf ceux de test et les adresses techniques.
- SasPay se décrit comme une couche technique d'intégration; les conditions et l'éligibilité des prestataires de paiement sous-jacents s'appliquent aussi.

## Moyens disponibles pour la Côte d'Ivoire

La page de paiement interroge côté serveur `GET /api/v1/pricing/my-rates/`, puis n'affiche que les réseaux `CI` dont `payin.available` vaut `true`. La clé API ne quitte jamais le serveur. La liste est donc issue des disponibilités réelles du compte marchand, plutôt que d'une liste de logos codée en dur. La page de règlement hébergée reste la source finale pour les options proposées à la transaction.

La réponse de cet endpoint décrit les réseaux; elle ne confirme pas séparément la disponibilité d'une carte bancaire. Ne pas afficher de moyen non présent dans les données du compte ou confirmé par l'écran de règlement. Vérifier le montant total et les frais avant de confirmer : depuis le 15/12/2026, les frais sont à la charge de l'école (`fee_charge_mode: DEDUCTED`, demandé à chaque checkout et réglé sur le compte marchand) : le client paie le prix de l'offre.

Références : [tarifs et disponibilités par réseau](https://docs.saspay.me/api-reference/reference/my-rates), [checkout hébergé](https://docs.saspay.me/api-reference/payments/checkout-create).

## Variables d'environnement

Dans Vercel, ajouter ces variables côté serveur pour les environnements concernés :

- `SASPAY_MODE` : `sandbox` pour le test ou `production` pour l'encaissement réel.
- `SASPAY_API_KEY` : clé SasPay autorisée pour `PAYIN`, du même environnement.
- `SASPAY_WEBHOOK_SECRET` : secret de signature configuré dans le tableau de bord SasPay.
- `SITE_URL` : origine HTTPS du site, par exemple `https://l-ecole-ivoirienne.vercel.app`.

Ne pas mettre les clés dans le code, un commit ou le chat. La clé sandbox ne protège pas contre un débit si le code appelle l'hôte de production; l'application sélectionne l'hôte par `SASPAY_MODE` et impose la correspondance du préfixe de clé.

## Confirmation du paiement

Le client paie sur le checkout hébergé SasPay (choix de l'opérateur, code OTP, carte et frais y sont gérés). L'identifiant de session est enregistré dans `payments.provider_ref` avant la redirection.

Le paiement est confirmé de deux façons indépendantes, toutes deux vérifiées côté serveur auprès de l'API (`GET /checkout-sessions/{id}/status/` puis `GET /payments/{id}/verify/`) :

1. **Au retour du client** sur `/paiement/retour` : la page relit l'état chez SasPay à chaque actualisation.
2. **Par webhook** : SasPay n'envoie ni `metadata` ni identifiant de session. Le webhook relit donc les checkouts en attente des dernières 48 h ayant le même montant.

Un paiement abandonné ne bloque plus le payeur : au paiement suivant, l'ancienne session est relue (activée si elle a été payée), sinon annulée.

En sandbox, l'issue est enregistrée pour le suivi, mais aucun abonnement n'est jamais activé.

## Webhook

Créer le webhook dans le tableau de bord du marchand et abonner les événements `transaction.success`, `transaction.failed` et `transaction.cancelled` à :

```text
https://<domaine-du-site>/api/webhooks/saspay
```

Enregistrer le secret de signature dans `SASPAY_WEBHOOK_SECRET`. L'endpoint vérifie le HMAC-SHA256 de `horodatage + "." + corps brut` et rejette les notifications de plus de cinq minutes.

## Base de données

Exécuter `supabase/migrations/20261227_process_saspay_webhooks.sql` dans l'éditeur SQL Supabase avant le déploiement. Cette migration réserve le rapprochement aux paiements SasPay en production, rend le traitement idempotent et limite l'exécution de la fonction à `service_role`.
