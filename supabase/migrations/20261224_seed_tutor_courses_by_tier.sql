-- Ajoute une fiche de cours repère pour chaque niveau suivi par le tuteur.

do $seed$
declare
  rec record;
begin
  if (
    select count(*)
    from public.levels
    where name in (
      'Troisième', 'Terminale A', 'Terminale A1', 'Terminale A2', 'Terminale B',
      'Terminale C', 'Terminale D', 'Terminale E', 'Terminale F1', 'Terminale F2',
      'Terminale F3', 'Terminale F4', 'Terminale G1', 'Terminale G2', 'Terminale G3'
    )
  ) <> 15 then
    raise exception 'Un ou plusieurs niveaux attendus sont absents de public.levels.';
  end if;

  for rec in
    select l.id as level_id, c.*
    from (values
      ('Troisième', 'troisième 3e BEPC mathématiques calcul littéral équations Thalès Pythagore statistiques physique chimie optique électricité SVT digestion sang sols français histoire géographie anglais',
       'Mathématiques : réduire, développer et factoriser avant de résoudre une équation; vérifie en remplaçant l’inconnue. Dans un triangle rectangle, Pythagore relie les trois côtés; Thalès s’emploie avec des droites parallèles. Révise aussi statistiques, lentilles, forces, énergie, loi d’Ohm, réactions chimiques, nutrition, digestion, circulation sanguine, reproduction et protection des sols. En français, construis un paragraphe avec idée, argument et exemple.'),
      ('Terminale A', 'terminale A français commentaire dissertation philosophie histoire géographie mathématiques fonctions suites statistiques probabilités anglais',
       'En français, analyse un procédé puis son effet; en dissertation, définis les termes et fais progresser les arguments. En philosophie, formule un problème et confronte des réponses justifiées. En histoire-géographie, appuie l’analyse sur des repères et des documents. En mathématiques, révise fonctions, suites, statistiques et probabilités selon la progression de la série.'),
      ('Terminale A1', 'terminale A1 mathématiques fonctions polynômes rationnelles logarithme exponentielle primitives intégrales suites statistiques probabilités français philosophie',
       'Pour étudier une fonction, fixe son domaine, calcule les limites utiles, dérive, étudie le signe puis les variations. Exemple : x²−8x+3=(x−4)²−13, donc le sommet est S(4;−13). Pour uₙ₊₁=0,5uₙ+3, le point fixe vérifie L=0,5L+3, donc L=6. Révise aussi logarithme, exponentielle, primitives, intégrales, statistiques et probabilités.'),
      ('Terminale A2', 'terminale A2 fonctions logarithme exponentielle suites statistiques probabilités mathématiques français philosophie histoire',
       'Pour f(x)=ln(x), commence par le domaine x>0 et utilise f′(x)=1/x. Pour g(x)=eˣ, g′(x)=eˣ et g reste positive. Pour une suite affine, cherche le point fixe L=aL+b, puis étudie uₙ−L. En statistique à deux variables, calcule les points moyens et interprète l’ajustement; en probabilité, définis d’abord l’univers.'),
      ('Terminale B', 'terminale B économie croissance PIB emploi revenu inflation commerce développement dissertation français philosophie mathématiques',
       'Le taux de croissance vaut (valeur finale−valeur initiale)÷valeur initiale×100. Si le PIB passe de 18 000 à 18 900, le taux est 5 %. Distingue croissance et développement, puis explique les effets possibles sur emploi, revenus et conditions de vie. En dissertation économique, définis les notions, pose une question centrale et justifie chaque argument par un mécanisme et un exemple.'),
      ('Terminale C', 'terminale C mathématiques nombres complexes limites dérivation intégrales probabilités physique mécanique électromagnétisme chimie SVT',
       'Pour z=a+ib, identifie parties réelle et imaginaire, conjugué et module. En analyse, justifie domaine, limites, dérivée, signe et variations. En mécanique, précise système et référentiel, puis dresse le bilan des forces. En électricité, identifie les grandeurs du circuit; en chimie, équilibre les atomes et charges avant le calcul. Révise aussi intégrales, probabilités et analyse de documents en SVT.'),
      ('Terminale D', 'terminale D mathématiques fonctions dérivation logarithmes suites probabilités physique électricité chimie SVT reproduction hérédité santé géologie',
       'En mathématiques, travaille fonctions, dérivation, logarithmes, suites, statistiques et probabilités. En physique, indique le référentiel et représente les forces avant d’appliquer une loi; en circuit alternatif, distingue valeurs efficaces et maximales. En chimie, équilibre l’équation. En SVT, relie une observation à une explication sur reproduction, hérédité, milieu intérieur, santé ou géologie en justifiant chaque étape.'),
      ('Terminale E', 'terminale E sciences appliquées technologie systèmes mesures énergie mécanique électricité mathématiques',
       'Pour étudier un système technique, nomme sa fonction, ses entrées et ses sorties. Convertis les données en unités cohérentes, annonce la relation choisie, effectue le calcul puis interprète le résultat. Pour la puissance, P=E/t. Sur un schéma, identifie chaque composant et son rôle; pour une mesure, indique appareil, calibre, unité et précaution de sécurité.'),
      ('Terminale F1', 'terminale F1 construction mécanique fabrication matériaux dessin industriel cotation usinage tolérances contrôle sécurité',
       'En fabrication mécanique, lis les vues et repère les références avant de préparer une gamme opératoire. Distingue cote nominale et intervalle de tolérance; choisis ensuite l’instrument adapté et compare la mesure aux limites admissibles. Relie matériau, procédé, précision et fonction de la pièce. Décris les contrôles réalisés et applique les consignes de sécurité de l’atelier.'),
      ('Terminale F2', 'terminale F2 électronique circuits diode transistor amplificateur mesures diagnostic',
       'Pour analyser un montage, repère alimentation, entrée, sortie et composants. Une diode conduit principalement en sens passant; un transistor peut commuter ou amplifier selon sa polarisation. Lis le schéma avant de mesurer, choisis un calibre sûr et compare la valeur observée à la valeur attendue. Pour diagnostiquer, vérifie une hypothèse à la fois.'),
      ('Terminale F3', 'terminale F3 électrotechnique courant alternatif puissance énergie moteur transformateur protection',
       'En courant alternatif, distingue tension et courant efficaces, fréquence et déphasage. Pour une charge monophasée, P=UI cos φ; la puissance apparente est S=UI. Un transformateur idéal relie rapports de tension et de spires. Analyse le trajet de l’énergie, le rôle du moteur et des protections, puis calcule le rendement à partir des puissances utile et absorbée.'),
      ('Terminale F4', 'terminale F4 génie civil bâtiment matériaux béton métrés plans échelles chantier structures',
       'Sur un plan au 1:100, 1 cm représente 1 m sur le terrain. Pour une dalle de 8 m×5 m et 0,12 m d’épaisseur, V=8×5×0,12=4,8 m³; avec 5 % de marge, prévoir 5,04 m³. Pour un métré, décompose l’ouvrage, calcule chaque quantité avec son unité et explique les hypothèses retenues.'),
      ('Terminale G1', 'terminale G1 secrétariat administration communication courrier prise de notes classement bureautique organisation',
       'Un courrier professionnel présente un objet précis, le contexte utile, une demande claire et une formule de clôture. Pour prendre des notes, repère idées, noms, dates et décisions, puis restitue-les sans changer leur sens. La gestion de l’information comprend création, mise en forme, classement, recherche et transmission. Vérifie lisibilité, exactitude, confidentialité et délai.'),
      ('Terminale G2', 'terminale G2 comptabilité SYSCOHADA écritures TVA amortissements provisions rapprochement bancaire états financiers mathématiques financières',
       'Pour un achat de 250 000 F CFA HT avec TVA à 18 %, la TVA vaut 45 000 F CFA et le TTC 295 000 F CFA. Selon l’opération, débite les comptes de charge et de TVA récupérable, puis crédite le fournisseur; vérifie l’égalité débits/crédits. Révise pièces justificatives, journal, balance, amortissements, rapprochement bancaire, états financiers et intérêts composés.'),
      ('Terminale G3', 'terminale G3 commerce marché client produit prix distribution communication vente négociation stocks calculs commerciaux',
       'La marge commerciale est prix de vente−coût d’achat. Pour un coût de 12 000 F CFA et une vente à 15 000 F CFA, la marge est 3 000 F CFA; taux de marge=25 %, taux de marque=20 %. En démarche commerciale, analyse le client et le marché, découvre le besoin, argumente une proposition, confirme les conditions et mesure le résultat.')
    ) as c(level_name, keywords, body)
    join public.levels as l on l.name = c.level_name
  loop
    if not exists (
      select 1 from public.ai_knowledge k
      where k.level_id = rec.level_id
        and k.title = 'Cours repère — ' || rec.level_name
        and k.source = 'L’École Ivoirienne'
    ) then
      insert into public.ai_knowledge
        (level_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active)
      values (
        rec.level_id, null, 'Cours et méthodes', 'Cours repère — ' || rec.level_name,
        'cours', rec.keywords || ' cours leçon méthode exemple', rec.body,
        'L’École Ivoirienne', 'gratuit'::public.access_tier, true
      );
    end if;
  end loop;
end;
$seed$;
