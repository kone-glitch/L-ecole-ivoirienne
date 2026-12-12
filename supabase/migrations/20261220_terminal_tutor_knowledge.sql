-- Classe le contenu du tuteur par abonnement et ajoute un premier corpus
-- Terminale/Troisième original, indexé par les niveaux de l'application.

alter table public.ai_knowledge
  add column if not exists access_tier public.access_tier not null default 'gratuit';

create index if not exists ai_knowledge_tier_search_idx
  on public.ai_knowledge (level_id, access_tier, active, created_at desc);

create or replace function public.search_knowledge_for_tier(
  p_level_id integer,
  p_question text,
  p_limit integer default 3,
  p_tier text default 'gratuit'
)
returns table (id uuid, title text, kind text, extrait text)
language sql
stable
security definer
set search_path = ''
as $function$
  with params as (
    select
      websearch_to_tsquery(
        'french',
        coalesce((
          select string_agg(tokens.token, ' OR ')
          from (
            select distinct parts.token
            from regexp_split_to_table(
              regexp_replace(lower(coalesce(nullif(trim(p_question), ''), '')), '[^[:alnum:]]+', ' ', 'g'),
              '\s+'
            ) as parts(token)
            where char_length(parts.token) >= 3
            limit 12
          ) as tokens
        ), '')
      ) as query,
      case p_tier when 'premium' then 2 when 'standard' then 1 else 0 end as max_rank
  ),
  fiches as (
    select
      k.id,
      k.title,
      k.kind,
      k.body,
      k.created_at,
      to_tsvector(
        'french',
        concat_ws(' ', k.title, k.chapter, k.keywords, k.body)
      ) as document
    from public.ai_knowledge as k
    where k.active
      and k.level_id = p_level_id
      and case k.access_tier::text
        when 'premium' then 2
        when 'standard' then 1
        else 0
      end <= (select max_rank from params)
  )
  select f.id, f.title, f.kind, left(f.body, 5000) as extrait
  from fiches as f
  cross join params as p
  where (p.query <> ''::tsquery and f.document @@ p.query)
     or (
       nullif(trim(p_question), '') is not null
       and f.title ilike '%' || left(trim(p_question), 100) || '%'
     )
  order by ts_rank_cd(f.document, p.query) desc, f.created_at desc
  limit least(greatest(coalesce(p_limit, 3), 1), 5);
$function$;

revoke all on function public.search_knowledge_for_tier(integer, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.search_knowledge_for_tier(integer, text, integer, text)
  to service_role;

do $seed$
declare
  rec record;
  v_series text[] := array[
    'Terminale A', 'Terminale A1', 'Terminale A2', 'Terminale B',
    'Terminale C', 'Terminale D', 'Terminale E', 'Terminale F1',
    'Terminale F2', 'Terminale F3', 'Terminale F4', 'Terminale G1',
    'Terminale G2', 'Terminale G3', 'Troisième'
  ];
begin
  if (select count(*) from public.levels where name = any(v_series)) <> cardinality(v_series) then
    raise exception 'Un ou plusieurs niveaux attendus sont absents de public.levels.';
  end if;

  for rec in
    select l.id as level_id, c.*
    from (values
      (
        'Terminale A',
        'Repères de révision — Français : lecture méthodique, commentaire, dissertation, expression écrite et maîtrise de la langue. Philosophie : analyser une notion, problématiser et argumenter. Histoire-Géographie : repères, acteurs, documents, cartes et composition. Langues vivantes : compréhension et expression. Mathématiques : fonctions, suites, statistiques et probabilités selon la progression de la classe. Reprends la progression de ton professeur et les sujets de ton établissement pour vérifier l’ordre exact des chapitres.',
        'Mathématiques — Soit f(x)=x²−8x+3. 1) Mets f sous forme canonique. 2) Donne le sommet de la parabole. 3) Résous f(x)=0. Correction : f(x)=(x−4)²−13 ; sommet S(4;−13) ; les racines sont 4−√13 et 4+√13. Pour le commentaire, annonce le thème, cite un procédé précis et explique son effet au lieu de paraphraser.',
        'Sujet blanc original — 1) Français : rédige l’introduction d’un commentaire sur un texte dénonçant l’inégalité sociale, puis propose deux axes avec un procédé et son effet pour chacun. 2) Philosophie : « La liberté consiste-t-elle à faire tout ce que l’on veut ? » Construis une problématique et un plan en trois mouvements. 3) Mathématiques : étudie f(x)=x²−8x+3 (forme canonique, variations, racines). Corrigé indicatif : la liberté suppose de distinguer désir, règle et responsabilité ; en maths, sommet (4;−13), décroissance puis croissance, racines 4±√13. Sujet d’entraînement original, non sujet officiel du BAC.'
      ),
      (
        'Terminale A1',
        'Repères de révision — Français (lecture, langue, commentaire/dissertation, expression), philosophie (notions, analyse et argumentation), histoire-géographie, langues vivantes et mathématiques. En mathématiques, révise fonctions polynomiales et rationnelles, logarithme/exponentielle suivant la progression, primitives et intégration, suites, statistiques à deux variables, dénombrement et probabilités. Le programme DPFC de mathématiques A1 est spécifique : demande à ton professeur la progression annuelle utilisée dans ton lycée.',
        'Mathématiques — Suite définie par u₀=2 et uₙ₊₁=0,5uₙ+3. 1) Cherche son point fixe L. 2) Calcule u₁ et u₂. 3) Conjecture la limite. Correction : L=0,5L+3 donc L=6 ; u₁=4, u₂=5 ; uₙ=6−4(0,5)ⁿ, donc uₙ tend vers 6. Vérifie la formule par récurrence.',
        'Sujet blanc original — 1) Mathématiques : étudie u₀=2, uₙ₊₁=0,5uₙ+3, établis uₙ=6−4(0,5)ⁿ et calcule le premier rang où uₙ>5,5. Réponse : n=4 car u₃=5,5 et u₄=5,75. 2) Français : rédige un paragraphe argumenté sur le rôle de l’école. 3) Philosophie : explique la différence entre opinion et connaissance à l’aide d’un exemple. Sujet d’entraînement original, à compléter avec la progression du lycée.'
      ),
      (
        'Terminale A2',
        'Repères de révision — Français, philosophie, histoire-géographie, langues vivantes et mathématiques. En mathématiques : étude de fonctions, logarithme et exponentielle selon la progression, suites, statistiques à deux variables, dénombrement et probabilités ; entraîne-toi à interpréter les résultats et à rédiger les étapes. Les thèmes et l’ordre des leçons sont à confirmer avec le programme annuel DPFC utilisé par ton établissement.',
        'Statistiques — Une classe compte 10 élèves ayant obtenu 8/20 et 20 élèves ayant obtenu 14/20. Calcule la moyenne. Correction : (10×8+20×14)/30=(80+280)/30=12. La moyenne est 12/20. Pour une série statistique à deux variables, identifie d’abord les variables, calcule les points moyens, puis interprète le sens de l’ajustement demandé.',
        'Sujet blanc original — 1) Statistiques : les couples (heures de révision, note) sont (1,7), (2,9), (3,11), (4,13). Calcule les moyennes puis propose un ajustement affine. Corrigé : x̄=2,5 et ȳ=10 ; les points sont alignés sur y=2x+5. 2) Philosophie : « Le progrès technique rend-il l’homme plus libre ? » Présente une problématique et deux arguments opposés. 3) Français : résume en cinq lignes une thèse et deux arguments d’un texte d’idées. Sujet original d’entraînement, non officiel.'
      ),
      (
        'Terminale B',
        'Repères de révision — Français, philosophie, histoire-géographie, langues vivantes, mathématiques et sciences économiques et sociales. En économie : croissance et mesure de l’activité, facteurs et limites de la croissance, emploi/chômage, inflation, revenus, développement, échanges et méthodes de dissertation économique selon le cours. Utilise les définitions et modèles vus en classe et distingue toujours croissance (variation de production) et développement (transformations plus larges).',
        'Économie — Le PIB passe de 24 000 à 25 200 milliards de F CFA. Calcule le taux de croissance. Correction : (25 200−24 000)/24 000×100=5 %. Interprétation : la production mesurée a augmenté de 5 % sur la période ; cela ne prouve pas à lui seul que le bien-être de chaque habitant a progressé.',
        'Sujet blanc original — 1) Économie : définis la croissance, présente deux facteurs et deux limites sociales ou environnementales, puis propose un plan de dissertation sur « La croissance suffit-elle à améliorer le bien-être ? ». 2) Calcul : un PIB passe de 18 000 à 18 900. Réponse : taux=5 %. 3) Français : construis une introduction et une conclusion cohérentes. Corrigé indicatif : distinguer hausse de la production, répartition des revenus et qualité de vie ; mobiliser facteurs, emplois, inégalités et externalités. Sujet d’entraînement original, non officiel.'
      ),
      (
        'Terminale C',
        'Repères de révision — Français, anglais, philosophie, histoire-géographie et sciences. Mathématiques : nombres complexes, limites/continuité, dérivation et étude de fonctions, primitives/intégrales, logarithme/exponentielle, suites, équations différentielles, statistiques et probabilités, géométrie plane/de l’espace, coniques et arithmétique selon la progression. Physique-chimie : mécanique, électricité et transformations chimiques du programme. SVT : géologie/sols/énergie, communication, reproduction, hérédité et métabolisme. Sources : programmes DPFC Terminale C en mathématiques, physique-chimie et SVT.',
        'Mathématiques — Pour x>0, f(x)=x²−2 ln(x). Calcule f′(x), étudie son signe et donne le minimum. Correction : f′(x)=2x−2/x=2(x²−1)/x ; elle est négative sur ]0;1[, nulle en 1, positive sur ]1;+∞[. Minimum f(1)=1.',
        'Sujet blanc original — 1) Analyse : étudie f(x)=x²−2 ln(x) sur ]0;+∞[ et prouve f(x)≥1. 2) Probabilités : une urne contient 3 boules rouges et 2 bleues ; deux tirages avec remise. Donne P(deux rouges) et P(une de chaque couleur). Corrigé : minimum de f égal à 1 en x=1 ; P(RR)=9/25 ; P(une de chaque)=12/25. 3) Physique : explique le bilan énergétique d’un système mécanique en nommant les transferts. Sujet blanc d’entraînement original, non officiel; compléter avec les sujets des chapitres étudiés.'
      ),
      (
        'Terminale D',
        'Repères de révision — Français, anglais, philosophie, histoire-géographie, mathématiques, physique-chimie et SVT. Mathématiques : fonctions, limites, dérivation, logarithme/exponentielle, primitives/intégrales, suites, probabilités/statistiques et géométrie selon le programme D. Physique-chimie : mécanique, électricité et chimie. SVT : ressources minérales, reproduction/hérédité, milieu intérieur et autres thèmes prescrits. Les programmes DPFC distinguent bien les séries C et D : ne transpose pas automatiquement les chapitres ou coefficients.',
        'Mathématiques — Pour x>0, g(x)=x+1+4/x. Montre que g(x)≥5. Correction : x+4/x−4=(x−2)²/x≥0 ; ainsi g(x)−5=(x−2)²/x≥0. Le minimum 5 est atteint pour x=2.',
        'Sujet blanc original — 1) Analyse : étudie g(x)=x+1+4/x sur ]0;+∞[, ses limites, variations et minimum. Corrigé : g′(x)=1−4/x² ; décroît sur ]0;2], croît sur [2;+∞[, minimum 5. 2) SVT : explique comment une variation d’un facteur du milieu peut influencer une population, en construisant une chaîne cause-conséquence et en citant une preuve. 3) Physique : présente un schéma de forces avant d’appliquer une loi du mouvement. Sujet original, non officiel; suivre les chapitres traités en classe.'
      ),
      (
        'Terminale E',
        'Repères de révision — Série scientifique et technologique : Français, langues, philosophie/histoire-géographie selon l’emploi du temps, mathématiques, physique-chimie et disciplines technologiques de la filière. Organise les révisions autour de l’analyse quantitative, des mesures, des systèmes techniques et de la résolution de problèmes. Les intitulés exacts des modules technologiques varient selon le parcours et l’établissement : vérifie les progressions du lycée avant de considérer cette synthèse comme exhaustive.',
        'Électricité appliquée — Une résistance de 12 Ω est traversée par un courant de 2 A. Calcule la tension et la puissance dissipée. Correction : U=RI=24 V ; P=UI=48 W. Vérifie les unités et indique le sens du transfert énergétique.',
        'Sujet blanc original — 1) Électricité : pour R=12 Ω et I=2 A, calcule U et P puis l’énergie consommée en 30 min. Corrigé : U=24 V, P=48 W, E=Pt=48×1800=86 400 J. 2) Technologie : dessine un système technique simple, nomme entrée, fonction et sortie, puis propose un contrôle de sécurité. 3) Français : rédige une courte argumentation structurée. Sujet d’entraînement original; modules techniques à caler sur la progression du lycée.'
      ),
      (
        'Terminale F1',
        'Repères de révision — Français, langues, mathématiques/sciences appliquées et enseignements techniques de construction mécanique et fabrication. Révise lecture de plans, cotation, choix des procédés, matériaux, tolérances, chaînes de cotes, sécurité et contrôle dimensionnel selon les travaux pratiques réalisés. Les documents DPFC accessibles en ligne couvrent surtout le secondaire général; la progression technique de F1 doit être confirmée auprès du lycée.',
        'Mécanique — Un moteur fournit une puissance utile de 2 kW à 1 500 tr/min. Calcule le couple avec P=Cω et ω=2πn/60. Correction : ω≈157,08 rad/s ; C=2000/157,08≈12,73 N·m. Précise les unités et le rendement si une puissance absorbée est donnée.',
        'Sujet blanc original — 1) Mécanique : un arbre tourne à 1 200 tr/min et transmet 1,5 kW. Calcule ω puis le couple. Corrigé : ω=40π≈125,66 rad/s ; C≈11,94 N·m. 2) Étude de fabrication : propose un ordre logique pour usiner une pièce prismatique, citer deux contrôles et une règle de sécurité. 3) Plan : explique la fonction d’une tolérance dimensionnelle. Sujet d’entraînement original, pas une annale officielle.'
      ),
      (
        'Terminale F2',
        'Repères de révision — Français, langues, mathématiques/sciences appliquées et enseignements techniques d’électronique. Travaille schémas normalisés, composants, lois des circuits, mesures, fonctions de base, lecture de documentation, diagnostic et sécurité électrique à partir des montages du lycée. Cette fiche est une trame de révision technique; vérifie les références de composants et la liste exacte des modules dans ta progression F2.',
        'Filtre RC — Pour R=10 kΩ et C=10 µF, calcule la constante de temps τ=RC. Correction : τ=10 000×10×10⁻⁶=0,1 s. Pour un premier ordre, le régime transitoire est pratiquement établi après environ 5τ, soit 0,5 s.',
        'Sujet blanc original — 1) Circuit RC : R=4,7 kΩ, C=47 µF. Calcule τ et estime 5τ. Corrigé : τ≈0,221 s et 5τ≈1,10 s. 2) Électronique : à partir d’un schéma fourni par l’enseignant, identifie alimentation, entrée, sortie et composant actif; décris une méthode de diagnostic sans court-circuiter le montage. 3) Mesures : explique pourquoi le calibre du multimètre se choisit avant la mesure. Sujet original, non annale officielle.'
      ),
      (
        'Terminale F3',
        'Repères de révision — Français, langues, mathématiques/sciences appliquées et enseignements techniques d’électrotechnique. Révise grandeurs électriques, courant alternatif, puissance/énergie, protections, machines et installations à partir des schémas et travaux pratiques de l’établissement. Priorité aux unités, au dimensionnement, à la lecture de schémas et aux règles de consignation. Vérifie les normes et modules prescrits auprès du professeur de F3.',
        'Énergie électrique — Un appareil de 1,2 kW fonctionne pendant 2 h 30. Calcule l’énergie en kWh puis en joules. Correction : E=1,2×2,5=3 kWh ; 3×3,6×10⁶=10,8 MJ. La durée doit être exprimée en heures pour obtenir les kWh.',
        'Sujet blanc original — 1) Puissance : un moteur monophasé reçoit U=230 V, I=8 A et cosφ=0,8. Calcule la puissance active. Corrigé : P=UIcosφ=230×8×0,8=1 472 W. 2) Protection : indique le rôle d’un disjoncteur et d’une mise à la terre. 3) Énergie : calcule l’énergie consommée en 3 h par une charge de 1,2 kW : 3,6 kWh. Sujet d’entraînement original; valider les conventions avec le cours.'
      ),
      (
        'Terminale F4',
        'Repères de révision — Français, langues, mathématiques/sciences appliquées et enseignements techniques de génie civil/construction. Révise lecture de plans, échelles, métrés, géométrie, matériaux, implantation, résistance élémentaire, organisation du chantier et prévention des risques à partir des projets du lycée. Les détails de calcul et les normes doivent suivre les documents de cours et les consignes techniques de l’établissement.',
        'Métré — Une dalle mesure 8 m sur 5 m et son épaisseur est de 0,12 m. Calcule le volume de béton, puis ajoute 5 % de marge. Correction : V=8×5×0,12=4,8 m³ ; avec marge, 4,8×1,05=5,04 m³.',
        'Sujet blanc original — 1) Métré : une salle de 9 m×6 m reçoit une dalle de 0,10 m. Calcule le volume puis ajoute 5 %. Corrigé : 5,4 m³ puis 5,67 m³. 2) Plan à l’échelle 1:100 : une longueur mesurée de 7,2 cm représente 7,2 m. 3) Chantier : cite trois risques et une prévention adaptée à chacun. Sujet original d’entraînement, non annale officielle.'
      ),
      (
        'Terminale G1',
        'Repères de révision — Français professionnel, langues, bureautique, secrétariat et communication administrative. Travaille rédaction et mise en forme de courriers, prise de notes, classement, circulation de l’information, organisation d’une réunion, accueil et confidentialité. Les modules DPFC de formation technique décrivent des compétences de secrétariat et de communication; confirme les logiciels et épreuves pratiques retenus par ton lycée.',
        'Courrier professionnel — Rédige l’objet d’une lettre demandant un devis pour 20 cartons de papier. Correction possible : « Objet : Demande de devis pour la fourniture de vingt cartons de papier A4 ». Dans le corps, précise quantité, caractéristiques, délai souhaité et coordonnées; garde un ton courtois et une demande claire.',
        'Sujet blanc original — 1) Rédige un courriel professionnel demandant un devis pour 20 cartons A4 avec livraison sous 10 jours. Éléments attendus : objet, formule d’appel, caractéristiques, délai, formule de politesse et signature. 2) Classe ces dossiers par ordre alphabétique : Kouassi, Amani, Yao. Réponse : Amani, Kouassi, Yao. 3) Propose un ordre du jour de réunion en trois points. Sujet original de pratique, pas annale officielle.'
      ),
      (
        'Terminale G2',
        'Repères de révision — Comptabilité/finance : principes du SYSCOHADA, pièces justificatives, journal, grand livre, balance, TVA, immobilisations, amortissements/provisions, rapprochement bancaire, travaux d’inventaire et états financiers selon la progression. Ajoute comptabilité analytique, contrôle de gestion, mathématiques financières et outils informatiques si ces modules figurent au plan du lycée. Contrôle toujours le sens débit/crédit et la pièce justificative.',
        'Comptabilité — Achat de marchandises : 100 000 F CFA HT, TVA 18 %, facture à crédit. Calcule la TVA et le TTC puis indique le principe d’écriture. Correction : TVA=18 000 ; TTC=118 000. Débiter achats 100 000 et TVA récupérable 18 000; créditer fournisseur 118 000, sous réserve des comptes exacts prescrits par le SYSCOHADA enseigné.',
        'Sujet blanc original — 1) Facture : achat à crédit de 250 000 F CFA HT, TVA 18 %. Corrigé : TVA 45 000; TTC 295 000; débit achats 250 000, débit TVA récupérable 45 000, crédit fournisseur 295 000 (numéros à vérifier dans le plan de comptes du cours). 2) Explique l’objectif du rapprochement bancaire et cite deux causes d’écart. 3) Calcule un amortissement linéaire annuel de 600 000 F CFA sur 5 ans : 120 000 F CFA. Sujet d’entraînement original, non officiel.'
      ),
      (
        'Terminale G3',
        'Repères de révision — Techniques commerciales : étude du marché, clientèle, produit/prix/distribution/communication, prospection, vente et négociation, documents commerciaux, stocks, calculs commerciaux et relation client selon les modules du lycée. Entraîne-toi à justifier les décisions par des données, à calculer marge/remise et à rédiger des réponses professionnelles. Les contenus exacts dépendent de la progression de l’enseignement technique.',
        'Marge — Un article est acheté 8 000 F CFA et revendu 10 000 F CFA. Calcule la marge commerciale puis le taux de marge sur le coût d’achat. Correction : marge=2 000 F CFA ; taux de marge=2 000/8 000×100=25 %. Ne confonds pas taux de marge et taux de marque.',
        'Sujet blanc original — 1) Calcul commercial : coût d’achat 12 000 F CFA, prix de vente 15 000 F CFA. Calcule marge, taux de marge et taux de marque. Corrigé : marge=3 000 ; taux de marge=25 % ; taux de marque=20 %. 2) Propose trois questions de découverte des besoins pour un client choisissant un téléphone. 3) Présente deux actions de fidélisation et un indicateur pour mesurer leur efficacité. Sujet original d’entraînement, non annale officielle.'
      ),
      (
        'Troisième',
        'Repères du programme et du BEPC — Mathématiques : calcul littéral, racines carrées, calcul numérique, équations et inéquations dans R, systèmes dans R×R, applications affines, statistiques, triangle rectangle, théorème de Thalès, angles inscrits, vecteurs et coordonnées, équations de droites, solides et transformations du plan. Physique-Chimie : optique (lentilles, œil), mécanique (masse/poids, forces, équilibre, travail, puissance et énergie), électricité (puissance/énergie, loi d’Ohm et circuits), réactions chimiques (eau, alcanes, oxydation-réduction, acides/bases). SVT : nutrition humaine, digestion, sang et circulation; reproduction, prévention des grossesses précoces et VIH; relations sols-plantes, dégradation, protection et amélioration des sols. Ajoute Français, Anglais, Histoire-Géographie, EDHC et EPS selon l’emploi du temps. Références des programmes de 3e publiées par la DPFC.',
        'Mathématiques — 1) Résous 3x−5=16. Réponse : x=7. 2) Un triangle rectangle a pour côtés de l’angle droit 6 cm et 8 cm. Calcule l’hypoténuse. Réponse : √(36+64)=10 cm. Physique — Un appareil de 60 W fonctionne 3 h : E=Pt=180 Wh=0,18 kWh. SVT — Cite deux rôles des aliments énergétiques et une pratique de protection du sol. Correction : glucides/lipides fournissent de l’énergie; le paillage ou la jachère limite la dégradation du sol.',
        'Sujet blanc original BEPC — 1) Mathématiques : développe (x−3)(x+4), résous 2x+7=19, puis dans un triangle rectangle de côtés 5 cm et 12 cm calcule l’hypoténuse. Corrigé : x²+x−12 ; x=6 ; hypoténuse=13 cm. 2) Physique-Chimie : une résistance de 6 Ω est traversée par 2 A. Calcule U et P. Corrigé : U=RI=12 V ; P=UI=24 W. 3) SVT : explique en deux étapes le trajet d’un aliment dans la digestion et donne deux moyens de protéger un sol cultivé. 4) Français : rédige un paragraphe argumenté sur l’importance de la scolarisation. Sujet original d’entraînement, non annale officielle; réviser aussi les chapitres et épreuves au programme de l’établissement.'
      )
    ) as c(level_name, free_body, standard_body, premium_body)
    join public.levels as l on l.name = c.level_name
  loop
    if not exists (
      select 1 from public.ai_knowledge k
      where k.level_id = rec.level_id
        and k.title = 'Programme et repères de révision — ' || rec.level_name
        and k.source = 'L’École Ivoirienne'
    ) then
      insert into public.ai_knowledge
        (level_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active)
      values (
        rec.level_id, null, case when rec.level_name = 'Troisième' then 'Programme annuel — BEPC' else 'Programme annuel' end,
        'Programme et repères de révision — ' || rec.level_name,
        'programme', case when rec.level_name = 'Troisième'
          then 'programme troisième 3e BEPC matières chapitres révisions'
          else 'programme terminale série matières chapitres révisions BAC' end,
        rec.free_body,
        'L’École Ivoirienne',
        'gratuit', true
      );
    end if;

    if not exists (
      select 1 from public.ai_knowledge k
      where k.level_id = rec.level_id
        and k.title = 'Exercice corrigé — ' || rec.level_name
        and k.source = 'L’École Ivoirienne'
    ) then
      insert into public.ai_knowledge
        (level_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active)
      values (
        rec.level_id, null, 'Entraînement corrigé',
        'Exercice corrigé — ' || rec.level_name,
        'exercice', case when rec.level_name = 'Troisième'
          then 'exercice corrigé entraînement troisième 3e BEPC'
          else 'exercice corrigé méthode entraînement terminale BAC' end,
        rec.standard_body,
        'L’École Ivoirienne',
        'standard', true
      );
    end if;

    if not exists (
      select 1 from public.ai_knowledge k
      where k.level_id = rec.level_id
        and k.title = case when rec.level_name = 'Troisième'
          then 'Sujet blanc BEPC corrigé — ' || rec.level_name
          else 'Sujet blanc BAC corrigé — ' || rec.level_name end
        and k.source = 'L’École Ivoirienne'
    ) then
      insert into public.ai_knowledge
        (level_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active)
      values (
        rec.level_id, null, case when rec.level_name = 'Troisième' then 'Sujet blanc BEPC et corrigé' else 'Sujet blanc BAC et corrigé' end,
        case when rec.level_name = 'Troisième'
          then 'Sujet blanc BEPC corrigé — ' || rec.level_name
          else 'Sujet blanc BAC corrigé — ' || rec.level_name end,
        'exercice', case when rec.level_name = 'Troisième'
          then 'sujet blanc BEPC examen corrigé troisième 3e'
          else 'sujet blanc BAC examen corrigé terminale série' end,
        rec.premium_body,
        'L’École Ivoirienne',
        'premium', true
      );
    end if;
  end loop;
end;
$seed$;
