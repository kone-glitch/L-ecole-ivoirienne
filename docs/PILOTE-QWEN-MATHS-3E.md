# ATHENA : pilote local Qwen3, maths de 3e

Ce changement ne s’active ni en production, ni sur Vercel, ni avec une base distante. Il ne change ni les modèles ni les forfaits du site public.

1. Préparer une base Supabase locale jetable à `http://127.0.0.1:54321`, avec les migrations du projet mais sans aucune donnée réelle. Créer `eleve-troisieme@lei-pilote.invalid` et `parent-troisieme@lei-pilote.invalid`, les relier, inscrire l’élève en 3e (ID 5), et préparer une leçon fictive validée de maths (matière ID 1), par exemple Thalès.
2. Exécuter le fichier `scripts/pilote-qwen-local.sql` uniquement sur cette base jetable, avec `psql --host=127.0.0.1 --port=54322 --username=postgres --dbname=postgres --set=ON_ERROR_STOP=1 --file=scripts/pilote-qwen-local.sql`. Le script refuse une base avec un autre élève, un mauvais rattachement ou sans leçon validée.
3. Dans `.env.local`, utiliser les clés de ce Supabase local, définir `LEI_PILOTE_ELEVE` avec l’UUID renvoyé par le script et laisser `OPENROUTER_API_KEY` vide.
4. Télécharger [Qwen3 4B Instruct](https://ollama.com/library/qwen3:4b-instruct-2507-q4_K_M) par `ollama pull qwen3:4b-instruct-2507-q4_K_M`, puis servir le modèle en local uniquement sur `127.0.0.1:11434` (ne pas exposer le port).
5. Lancer `npm run dev`. Depuis l’espace de l’élève fictif, essayer Thalès sans accord, puis avec l’accord donné depuis l’espace du parent fictif, puis après son retrait. Essayer une question de physique ou de Terminale : pas de réponse de fond. Arrêter le modèle : indisponibilité, aucun secours cloud.

Tests : `node --test --test-name-pattern="Qwen pilote" tests/ia.test.mts`. Pour inclure un vrai modèle en écoute locale, préfixer par `LEI_TEST_QWEN=1`. Aucun modèle ni données d’élèves ne sont envoyés à un prestataire par ces tests.

Le chemin habituel conserve les droits sur les cours, l’accord parental, le décompte et la vérification de réponse. Il reste à prévoir un hébergement privé permanent et à valider modération et signalements avant tout accès de vrais élèves. Ne pas exposer directement le port d’Ollama, ni héberger le service public sur le PC personnel.
