# Limites protégées contre les demandes simultanées

La migration `supabase/migrations/20270102_operations_atomiques.sql` regroupe en base, sous verrou, le contrôle et l'écriture pour : les essais de code famille, le nombre d'enfants, les avis du site et les petits mots gratuits du tuteur. Les limites elles-mêmes ne changent pas.

## Ordre d'application

1. Vérifier que `20261231b_site_reviews_production.sql` et `20261231_securite_avis_code_famille.sql` sont appliquées (sinon la migration s'arrête avec un message et ne change rien).
2. Exécuter `20270102_operations_atomiques.sql` dans l'éditeur SQL Supabase. L'ancien code continue de fonctionner.
3. Déployer le code.

Si le code est déployé avant la migration : l'ajout d'enfant, la liaison et les avis affichent « momentanément indisponible », et les petits mots du tuteur sont décomptés comme des questions normales.

Le jour de l'application, le compteur de petits mots repart de zéro : un élève peut en avoir jusqu'à 15 de plus ce jour-là.

## À vérifier en base : `consume_ai_question`

Cette fonction, qui applique le quota de questions, n'est pas dans le dépôt. Lire sa définition (lecture seule) :

```sql
select p.oid::regprocedure as fonction, p.prosecdef, p.proconfig,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as connecte,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('consume_ai_question', 'refund_ai_question');
```

Points à contrôler :

- le quota de l'élève est vérifié et augmenté dans une seule instruction (`insert … on conflict do update … where compteur < limite`) ou sous verrou (`for update`, `pg_advisory_xact_lock`) ; un `select` du compteur suivi d'un `update` sans verrou laisse passer une rafale ;
- même règle pour le plafond global (`global_limit`) ;
- `refund_ai_question` ne descend jamais sous zéro ;
- `search_path` figé, `anon` et `connecte` à `false`.

Puis versionner ces deux définitions dans `supabase/migrations`.
