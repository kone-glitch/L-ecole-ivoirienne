// Emploi du temps officiel par classe et ouverture des leçons. Base en mémoire, élèves et textes fictifs.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
// @ts-ignore extension requise par Node
import { choixLangue, semaineClasse, suitSaClasse, texteLecon } from "../lib/emploi-classe.ts";
// @ts-ignore extension requise par Node
import { consigneCours } from "../lib/cours-du-jour.ts";

const fichier = (chemin: string) => readFileSync(new URL(`../supabase/${chemin}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [STANDARD, GRATUIT, SPECIAL, SIXIEME] = [1, 2, 3, 4].map(id);
let db: PGlite;
const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const un = async (q: string, p: unknown[] = []) => Object.values((await lire(q, p))[0])[0] as any;
const regler = (t: string) => lire("update horloge set t = $1", [t]);

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type resource_type as enum ('cours', 'exercice', 'fiche');
    create type user_role as enum ('student', 'parent', 'admin');
    create table levels (id int primary key, code text); insert into levels values (1, '3EME'), (2, 'TLE_C'), (3, 'TLE_A1'), (4, '6EME');
    create table subjects (id int primary key, name text, slug text);
    insert into subjects values (1, 'Maths', 'maths'), (2, 'Français', 'francais'), (3, 'Anglais', 'anglais'), (4, 'PC', 'pc'), (5, 'SVT', 'svt'),
      (6, 'HG', 'hg'), (7, 'Philo', 'philo'), (8, 'Allemand', 'allemand'), (9, 'EDHC', 'edhc'), (10, 'Espagnol', 'espagnol');
    create table level_subjects (level_id int, subject_id int, coefficient int);
    insert into level_subjects select l, s, 1 from (values (1, array[1,2,3,4,5,6,8,9,10]), (2, array[1,2,3,4,5,6,7]), (3, array[1,2,3,5,6,7,8,10]), (4, array[1,2])) v(l, m), unnest(m) s;
    create table profiles (id uuid primary key, role user_role not null, level_id int, offre access_tier not null);
    insert into profiles values ('${STANDARD}', 'student', 1, 'standard'), ('${GRATUIT}', 'student', 1, 'gratuit'), ('${SPECIAL}', 'student', 1, 'gratuit'), ('${SIXIEME}', 'student', 4, 'standard');
    create function current_tier(p_user uuid) returns access_tier language sql as $$ select offre from public.profiles where id = p_user $$;
    create table special_abonnements (client_id uuid, parcours text, subject_id int, debut timestamptz, fin timestamptz, annule_le timestamptz);
    insert into special_abonnements values ('${SPECIAL}', 'scolaire', 8, now() - interval '900 days', now() + interval '900 days', null);
    create table conversations (id uuid primary key default gen_random_uuid());
    create table chapters (id int, level_id int, subject_id int, title text, position int, validated_at timestamptz);
    create table quiz (id uuid primary key, duree_minutes int);
    create table quiz_attempts (id uuid primary key, detail jsonb, created_at timestamptz, visible_le timestamptz);
    create table examen_sessions (id uuid primary key, termine boolean, sujet jsonb, reponses jsonb);
    create table resources (id uuid primary key default gen_random_uuid(), title text not null, type resource_type not null, level_id int not null,
      subject_id int, source text, access_tier access_tier not null default 'standard', published boolean not null default false, body text,
      lecon_no smallint check (lecon_no between 1 and 200));
    create table ai_knowledge (id uuid primary key default gen_random_uuid(), level_id int, subject_id int, chapter text, title text not null,
      kind text not null default 'cours', keywords text, body text not null, source text, active boolean not null default true,
      access_tier access_tier not null default 'gratuit', clair_origine text, clair_id text, clair_empreinte text, valide_le timestamptz);`);
  await db.exec(fichier("migrations/20270121_suivi_emploi_du_temps.sql"));
  const series = fichier("migrations/20270122_series_lecons_prix_special.sql");
  await db.exec(/alter table public\.seances_cours add column numero[^;]+;/.exec(series)![0]);
  await db.exec(/create function public\.seance_numero\(\)[\s\S]+?\n\$\$;/.exec(series)![0]);
  await db.exec(/create trigger seance_numero [^;]+;/.exec(series)![0]);
  await db.exec(fichier("migrations/20270201_lecons_verrouillees.sql"));
  // Leçon 1 de maths déjà ouverte ; 2 et 3 fermées ; français 1 et 2 fermées, avec un cours et des exercices.
  await db.exec(`insert into resources (title, type, level_id, subject_id, body, lecon_no, cle_lecon, published, access_tier) values
    ('Maths A', 'cours', 1, 1, 'x', 1, 'cle-m1', true, 'gratuit'), ('Maths A · Sujet', 'cours', 1, 1, 'x', 1, 'cle-m1p', false, 'premium'),
    ('Maths B', 'cours', 1, 1, 'x', 2, 'cle-m2', false, 'gratuit'), ('Maths C', 'cours', 1, 1, 'x', 3, 'cle-m3', false, 'gratuit'),
    ('Français A', 'cours', 1, 2, 'x', 1, 'cle-f1', false, 'gratuit'), ('Français A · Corrigé', 'exercice', 1, 2, 'x', 1, 'cle-f1s', false, 'standard'),
    ('Français B', 'cours', 1, 2, 'x', 2, 'cle-f2', false, 'gratuit')`);
  await db.exec(fichier("migrations/20270203_emploi_par_classe.sql"));
  // Toutes les fonctions lisent une heure fixée : même résultat à toute heure.
  await db.exec(`create table horloge (t timestamptz); insert into horloge values ('2026-12-17 12:00Z');
    create function public.now() returns timestamptz language sql as $$ select t from public.horloge $$;`);
  for (const { def } of await lire(`select pg_get_functiondef(oid) def from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('seances_du_jour', 'seance_commencer', 'seance_lecon', 'emploi_programmer', 'emploi_suivre', 'emploi_classe_regler', 'lecons_publier_dues')`))
    await db.exec(def.replaceAll(/(?<!public\.)\bnow\(\)/g, "public.now()"));
  await db.exec("alter table emplois_du_temps alter column modifie_le set default public.now()");
});

const dates = async () =>
  (await lire("select subject_id s, lecon_no n, to_char(publier_le at time zone 'UTC', 'MM-DD HH24:MI') le from resources where publier_le is not null order by 1, 2, title")).map((r) => `${r.s}/${r.n} ${r.le}`);

test("Les emplois du temps de départ : 3e et Terminales seulement, sans philosophie en 3e", async () => {
  assert.deepEqual(await lire("select level_id l, count(*)::int n from emploi_classes group by 1 order by 1"), [{ l: 1, n: 12 }, { l: 2, n: 11 }, { l: 3, n: 12 }]);
  assert.deepEqual(await lire("select distinct jour from emploi_classes order by 1"), [1, 3, 5, 6].map((jour) => ({ jour })), "quatre séances par semaine");
  assert.equal(await un("select count(*)::int from emploi_classes e where e.level_id = 1 and e.subject_id = 7"), 0);
  assert.deepEqual(await dates(), [], "la migration ne date aucune leçon");
});

test("S'inscrire : seulement les matières de l'offre, langue à choisir, rien sans abonnement", async () => {
  assert.equal(await un("select emploi_suivre($1)", [GRATUIT]), "abonnement");
  assert.equal(await un("select emploi_suivre($1)", [SIXIEME]), "aucun");
  assert.equal(await un("select emploi_suivre($1)", [STANDARD]), "langue");
  assert.equal(await un("select count(*)::int from emplois_du_temps"), 0);
  assert.equal(await un("select emploi_suivre($1, 8)", [STANDARD]), "ok");
  assert.equal(await un("select count(*)::int from emploi_creneaux where student_id = $1", [STANDARD]), 11);
  const langue = () => lire("select subject_id from emploi_creneaux where student_id = $1 and jour = 3 and heure = '19:50'", [STANDARD]);
  assert.deepEqual(await langue(), [{ subject_id: 8 }]);
  // Sans nouveau choix, la langue déjà suivie est gardée ; un autre choix la remplace.
  assert.equal(await un("select emploi_suivre($1)", [STANDARD]), "ok");
  assert.deepEqual(await langue(), [{ subject_id: 8 }]);
  assert.equal(await un("select emploi_suivre($1, 10)", [STANDARD]), "ok");
  assert.deepEqual(await langue(), [{ subject_id: 10 }]);
  // LEI Spécial : une seule matière payée, pas de choix à faire.
  assert.equal(await un("select emploi_suivre($1)", [SPECIAL]), "ok");
  assert.deepEqual(await lire("select jour, subject_id from emploi_creneaux where student_id = $1", [SPECIAL]), [{ jour: 3, subject_id: 8 }]);
});

test("Chaque leçon fermée reçoit la date de sa séance ; la leçon 1 déjà ouverte est donnée à la première", async () => {
  await lire("select seances_du_jour($1)", [STANDARD]);
  assert.equal(await un("select count(*)::int from seances_cours"), 0, "pas de séance avant qu'un début soit fixé");
  await assert.rejects(lire("select emploi_programmer(1, '2026-12-16')"), /DATE/);
  await assert.rejects(lire("select emploi_programmer(4, '2026-12-21')"), /GRILLE/);
  const bilan = await un("select emploi_programmer(1, '2026-12-21')");
  assert.equal(bilan.lecons, 5);
  assert.equal(bilan.premiere, "2026-12-21T18:00:00");
  assert.deepEqual(await dates(), ["1/2 12-25 18:00", "1/3 12-28 18:00", "2/1 12-23 18:00", "2/1 12-23 18:00", "2/2 12-26 18:00"]);
  assert.equal(await un("select to_char(le at time zone 'UTC', 'MM-DD HH24:MI') from lecons_calendrier where subject_id = 1 and lecon_no = 1"), "12-21 18:00");
  assert.equal(await un("select published from resources where cle_lecon = 'cle-m1'"), true);
  await lire("select seances_du_jour($1)", [STANDARD]);
  assert.equal(await un("select count(*)::int from seances_cours"), 0, "jeudi 17 : les cours n'ont pas commencé");
});

const seance = async (jour: string, matiere: number) => {
  await lire("select seances_du_jour($1)", [STANDARD]);
  return un("select id from seances_cours where student_id = $1 and jour = $2 and subject_id = $3", [STANDARD, jour, matiere]);
};
const donner = async (id: string) => {
  const no = await un("select seance_lecon($1, $2)", [STANDARD, id]);
  await lire("update seances_cours set titre = 'Maths ' || coalesce($2::text, 'libre'), lecon_no = $2::smallint where id = $1", [id, no]);
  return no;
};

test("À l'heure : la leçon s'ouvre seule et la séance donne celle-là, même avant le passage de la tâche", async () => {
  await regler("2026-12-21 18:01Z");
  assert.equal(await donner(await seance("2026-12-21", 1)), 1, "lundi : leçon 1 de maths");
  await regler("2026-12-25 17:59Z");
  const maths = await seance("2026-12-25", 1);
  assert.equal(await un("select seance_commencer($1, $2)", [STANDARD, maths]), "tot");
  await regler("2026-12-25 18:00:02Z");
  assert.equal(await un("select seance_commencer($1, $2)", [STANDARD, maths]), "ok");
  assert.equal(await un("select published from resources where cle_lecon = 'cle-m2'"), false);
  assert.equal(await un("select seance_lecon($1, $2)", [GRATUIT, maths]), null, "la séance d'un autre élève");
  assert.equal(await donner(maths), 2);
  assert.equal(await un("select published from resources where cle_lecon = 'cle-m2'"), true);
  assert.equal(await un("select published from resources where cle_lecon = 'cle-m3'"), false);
  assert.equal(await un("select numero from seances_cours where id = $1", [maths]), 2, "le numéro affiché est celui de la leçon");
});

test("Après la dernière leçon écrite : une leçon ouverte jamais suivie, puis aucune", async () => {
  const suite: (number | null)[] = [];
  for (const jour of ["2027-01-04", "2027-01-08"]) {
    await regler(`${jour} 18:05Z`);
    suite.push(await donner(await seance(jour, 1)));
  }
  assert.deepEqual(suite, [3, null]);
});

test("Changer l'emploi du temps : les élèves inscrits et les dates suivent ; une grille fausse est refusée", async () => {
  await regler("2027-01-12 12:00Z");
  await db.exec(`insert into resources (title, type, level_id, subject_id, body, lecon_no, cle_lecon) values ('Maths D', 'cours', 1, 1, 'x', 4, 'cle-m4'), ('SVT A', 'cours', 1, 5, 'x', 1, 'cle-s1')`);
  await lire("select emploi_programmer(1, '2027-01-18')");
  assert.deepEqual(await dates(), ["1/4 01-18 18:00", "5/1 01-20 18:55"], "une leçon déjà donnée n'est pas reprogrammée");
  const grille = (c: unknown) => un("select emploi_classe_regler(1, $1::jsonb)", [JSON.stringify(c)]);
  for (const faux of [[], {}, [{ jour: 8, heure: "18:00", matiere: 1 }], [{ jour: 1, heure: "23:30", matiere: 1 }], [{ jour: 1, heure: "18:00", matiere: 7 }],
    [1, 2, 3].map((matiere) => ({ jour: 1, heure: "18:00", matiere })), [1, 1].map((matiere) => ({ jour: 1, heure: "18:00", matiere }))])
    assert.equal(await grille(faux), "invalide", JSON.stringify(faux));
  assert.equal(await grille([{ jour: 2, heure: "19:00", matiere: 1 }, { jour: 6, heure: "09:00", matiere: 8 }, { jour: 6, heure: "09:00", matiere: 10 }]), "ok");
  assert.deepEqual(await dates(), ["1/4 01-19 19:00"], "matière retirée : sa leçon n'a plus de date");
  assert.deepEqual(await lire("select jour, heure, subject_id s from emploi_creneaux where student_id = $1 order by jour", [STANDARD]),
    [{ jour: 2, heure: "19:00:00", s: 1 }, { jour: 6, heure: "09:00:00", s: 10 }]);
  // Date enlevée à la main dans l'écran des leçons : le calendrier l'oublie.
  await lire(`select lecons_publication(1, 1, 'verrouiller', '[{"no": 4}]')`);
  assert.equal(await un("select count(*)::int from lecons_calendrier where subject_id = 1 and lecon_no = 4"), 0);
});

test("Un visiteur ou un élève ne peut rien lire ni lancer directement", async () => {
  for (const role of ["anon", "authenticated"]) {
    for (const f of ["emploi_programmer(integer, date)", "emploi_suivre(uuid, integer)", "emploi_classe_regler(integer, jsonb)", "seance_lecon(uuid, uuid)"])
      assert.equal(await un("select has_function_privilege($1, $2, 'execute')", [role, f]), false, `${role} ${f}`);
    for (const t of ["emploi_classes", "emploi_debuts", "lecons_calendrier"])
      assert.equal(await un("select has_table_privilege($1, $2, 'select')", [role, t]), false, `${role} ${t}`);
  }
});

const P = (jour: number, heure: string, subject_id: number, matiere: string) => ({ jour, heure, subject_id, matiere });
const places = [P(1, "18:00:00", 1, "Maths"), P(4, "18:00:00", 2, "Français"), P(6, "18:00:00", 10, "Espagnol"), P(6, "18:00:00", 8, "Allemand")];

test("Semaine affichée : première semaine avant le début, puis à partir d'aujourd'hui", () => {
  const d = [{ subject_id: 1, lecon_no: 2, le: "2026-12-21T18:00:00+00:00" }];
  const s = semaineClasse(places, d, "2026-12-21", new Date("2026-12-17T12:00Z"));
  assert.deepEqual(s.map((c: any) => [c.date, c.matieres.map((m: any) => `${m.nom} ${m.lecon}`)]),
    [["2026-12-21", ["Maths 2"]], ["2026-12-24", ["Français null"]], ["2026-12-26", ["Allemand null", "Espagnol null"]]]);
  assert.equal(semaineClasse(places, d, "2026-12-21", new Date("2026-12-22T12:00Z"))[0].date, "2026-12-24");
});

test("Langue à choisir et inscription à jour", () => {
  assert.deepEqual(choixLangue(places, [1, 2, 8, 10]).map((l: any) => l.nom), ["Allemand", "Espagnol"]);
  assert.deepEqual(choixLangue(places, [1, 8]), []);
  const suivi = [P(1, "18:00", 1, ""), P(4, "18:00", 2, ""), P(6, "18:00", 8, "")];
  assert.equal(suitSaClasse(places, suivi, [1, 2, 8, 10]), true);
  assert.equal(suitSaClasse(places, suivi.slice(1), [1, 2, 8, 10]), false);
  assert.equal(suitSaClasse(places, [...suivi.slice(0, 2), P(6, "19:00", 8, "")], [1, 2, 8, 10]), false);
});

test("Leçon écrite : le cours puis les exercices, sans répéter le titre", () => {
  const t = texteLecon(2, [
    { title: "Algèbre · Corrigé", body: "Réponse", type: "exercice", access_tier: "standard" },
    { title: "Algèbre · Développer", body: "Développer\nOn distribue.", type: "cours", access_tier: "gratuit" },
    { title: "Vide", body: " ", type: "cours", access_tier: "premium" },
  ])!;
  assert.equal(t.titre, "Algèbre · Développer");
  assert.match(t.contenu, /^## Leçon 2 : Algèbre · Développer\n\n### Développer\nOn distribue\.\n\n### Corrigé\nRéponse\n\n/);
  assert.equal(texteLecon(1, []), null);
  const c = consigneCours({ matiere: "Maths", lecon: { titre: "Algèbre", source: "reprise" }, faits: [], debut: false, ecrite: true, parties: [], offre: "standard" });
  assert.match(c, /leçon écrite/);
  assert.doesNotMatch(c, /reprends exactement/);
});

test("Le retour en arrière s'applique", async () => {
  await db.exec(fichier("rollback/20270203_emploi_par_classe.sql"));
  assert.equal(await un("select to_regclass('public.emploi_classes')"), null);
  await lire("select seances_du_jour($1)", [STANDARD]);
});
