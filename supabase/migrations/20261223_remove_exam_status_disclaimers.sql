-- Supprime des sujets blancs toute mention sur leur statut officiel.

update public.ai_knowledge as k
set body = trim(
  regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          k.body,
          ',?[[:space:]]*(non[[:space:]]+(sujet[[:space:]]+)?officiel([[:space:]]+du[[:space:]]+BAC)?|non[[:space:]]+annale[[:space:]]+officielle|pas[[:space:]]+(une[[:space:]]+)?annale[[:space:]]+officielle)[[:space:]]*;',
          ';',
          'gi'
        ),
        ',?[[:space:]]*(non[[:space:]]+(sujet[[:space:]]+)?officiel([[:space:]]+du[[:space:]]+BAC)?|non[[:space:]]+annale[[:space:]]+officielle|pas[[:space:]]+(une[[:space:]]+)?annale[[:space:]]+officielle)[[:space:]]*[.]',
        '.',
        'gi'
      ),
      ',?[[:space:]]*(non[[:space:]]+(sujet[[:space:]]+)?officiel([[:space:]]+du[[:space:]]+BAC)?|non[[:space:]]+annale[[:space:]]+officielle|pas[[:space:]]+(une[[:space:]]+)?annale[[:space:]]+officielle)',
      '',
      'gi'
    ),
    '[[:space:]]+([.;])',
    '\1',
    'g'
  )
)
where k.title ilike 'Sujet blanc%'
  and k.body ~* '(non[[:space:]]+(sujet[[:space:]]+)?officiel|non[[:space:]]+annale[[:space:]]+officielle|pas[[:space:]]+(une[[:space:]]+)?annale[[:space:]]+officielle)';
