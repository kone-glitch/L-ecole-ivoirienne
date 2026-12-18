# Hébergement privé et procédure de signalement

## Serveur pilote (uniquement des comptes et cours fictifs)

- Prévoir une VM Linux institutionnelle ou dédiée, 12 Go de RAM pour la recette, idéalement plus de CPU pour réduire l’attente. Oracle Ampere A1 Always Free peut servir d’essai si une instance est disponible ; il peut être récupéré en cas d’inactivité et ne constitue pas un hébergement garanti. Pour un vrai service, choisir une VM dédiée avec un budget approuvé, tester la charge et vérifier les engagements de traitement des données.
- Installer Ollama comme service depuis la [documentation Linux officielle](https://docs.ollama.com/linux). Avant le téléchargement, installer la surcharge `infra/ollama-lei-private.conf` dans `/etc/systemd/system/ollama.service.d/10-lei-private.conf`, puis redémarrer le service (`sudo systemctl daemon-reload` et `sudo systemctl restart ollama`).
- Sur la VM, exécuter `ollama pull qwen3:4b-instruct-2507-q4_K_M`. Vérifier `ss -ltn '( sport = :11434 )'` et `curl --fail http://127.0.0.1:11434/api/tags` : seul `127.0.0.1:11434` doit écouter, jamais `0.0.0.0` ni une interface publique.
- Garder l’accès SSH limité à l’administrateur (clé et pare-feu). Ne jamais ouvrir le port 11434, publier Ollama derrière un proxy public ou lui donner des données réelles dans ce pilote. Héberger la copie de recette de l’application et sa base de test sur la même VM, accessibles à l’administrateur par tunnel SSH, pas par internet.
- Suivre le guide du [pilote Qwen local](https://github.com/kone-glitch/L-ecole-ivoirienne/pull/34) pour ATHENA et le compte de test. Le pilote refuse Vercel et la production. L’architecture publique et l’activation d’un modèle pour vrais élèves nécessiteront une validation séparée.

## Signalement d'une réponse

1. Dans l’espace élève de test, ouvrir une réponse enregistrée du tuteur et choisir **Signaler cette réponse**, puis un motif. Aucun champ libre : on ne demande pas plus de détails à l’élève.
2. Dans **Admin → Signalements du tuteur**, l’administrateur principal consulte le motif et ouvre la seule réponse signalée. Assignation : responsable de l’école. Temps de traitement et suppléance à convenir avant toute ouverture publique.
3. Relire, traiter selon la procédure de l’école, puis cliquer **Marquer comme traité**. Le signalement n’envoie pas de copie de la conversation, de son texte ni de données à un prestataire. Une réponse supprimée retire le signalement associé. Cette file n’est pas un canal d’urgence.

Sources : [configuration locale Ollama](https://docs.ollama.com/faq) · [ressources gratuites Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
