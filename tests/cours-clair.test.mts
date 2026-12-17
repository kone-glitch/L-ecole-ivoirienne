// Cours de Clair : lecture du fichier, validation et recherche. Base en mémoire, textes fictifs.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
// @ts-ignore extension requise par Node
import { lireCours } from "../lib/ia/cours-clair.ts";
// @ts-ignore extension requise par Node
import { telechargerClair } from "../lib/ia/programme-clair.ts";

const ADMIN = "00000000-0000-0000-0000-000000000001";
const CODES = ["3EME", "TLE_A", "TLE_A1", "TLE_A2", "TLE_B", "TLE_C", "TLE_D", "TLE_E", "TLE_F1", "TLE_F2", "TLE_F3", "TLE_F4", "TLE_G1", "TLE_G2"];
const NIVEAUX = CODES.map((code, i) => ({ id: i + 1, code }));
const MATIERES = ["maths", "francais", "anglais", "pc", "svt", "hg", "philo"].map((slug, i) => ({ id: i + 1, slug }));
const TEXTE = "Une phrase fictive assez longue pour être acceptée comme leçon.";
const lecon = (plus = {}) => ({ id: "3e-maths-1", classes: ["3EME"], matiere: "maths", titre: "Leçon fictive", contenu: TEXTE, source: "Auteur fictif", ...plus });
const lu = (l: unknown[], origine: "clair" | "fichier" = "clair") => lireCours(JSON.stringify(l), origine, NIVEAUX, MATIERES);

let db: PGlite;
const lire = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows;
const importer = async (l: unknown[], origine: "clair" | "fichier" = "clair") => {
  const r = lu(l, origine);
  assert.ok(r.ok, JSON.stringify(r));
  return (await lire("select clair_importer($1, $2::jsonb) n", [origine, JSON.stringify(r.lecons)]))[0].n;
};
const etat = async (): Promise<any[]> => (await lire("select clair_etat() e"))[0].e;
const statuts = async () => Object.fromEntries((await etat()).map((l) => [l.id, l.statut]));
const valider = async (l: any[]) => (await lire("select clair_valider($1::jsonb, $2) n", [JSON.stringify(l), ADMIN]))[0].n;
const chercher = async (question: string, offre = "gratuit", niveau = 1) =>
  (await lire("select title from search_knowledge_for_tier($1, $2, 5, $3)", [niveau, question, offre])).map((r) => r.title).sort();

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create table profiles (id uuid primary key, role text, level_id int); insert into profiles values ('${ADMIN}', 'admin', null);
    create function current_tier(uuid) returns access_tier language sql as 'select ''gratuit''::public.access_tier';
    create table ai_agents (id text primary key, min_tier access_tier);
    create table concours (id int primary key, slug text, nom text, agent_id text, publie boolean, position int, source_url text, verifie_le date);
    create table concours_matieres (concours_id int, subject_id int); create table special_agents (subject_id int, agent_id text);
    create table parcours_concours (candidat_id uuid, concours_id int, actif boolean);
    create table special_abonnements (client_id uuid, parcours text, level_id int, subject_id int, annule_le timestamptz, debut timestamptz, fin timestamptz);
    create table levels (id int primary key, code text, name text, position int);
    create table subjects (id int primary key, slug text, name text);
    insert into subjects values (1,'maths','Mathématiques'),(2,'francais','Français'),(3,'anglais','Anglais'),(4,'pc','Physique-Chimie'),(5,'svt','SVT'),(6,'hg','Histoire-Géographie'),(7,'philo','Philosophie');
    create table ai_knowledge (id uuid primary key default gen_random_uuid(), level_id int not null references levels(id),
      subject_id int references subjects(id), chapter text, title text not null, kind text not null default 'cours', keywords text,
      body text not null, source text, active boolean not null default true, created_at timestamptz not null default now(),
      access_tier access_tier not null default 'gratuit');
    alter default privileges grant all on tables to anon, authenticated, service_role;
    alter default privileges grant execute on functions to anon, authenticated, service_role;`);
  for (const n of NIVEAUX) await db.query("insert into levels values ($1, $2, $2, $1)", [n.id, n.code]);
  await db.exec("insert into ai_knowledge (level_id, title, body) values (1, 'Fiche existante', 'Texte ancien sur les volcans')");
  // Copie de la recherche en production (15/12/2026).
  await db.exec(String.raw`
    create function search_knowledge_for_tier(p_level_id integer, p_question text, p_limit integer default 3, p_tier text default 'gratuit')
    returns table(id uuid, title text, kind text, extrait text) language sql stable security definer set search_path to '' as $f$
    with params as (
      select websearch_to_tsquery('french', coalesce((select string_agg(tokens.token, ' OR ') from (
          select distinct parts.token from regexp_split_to_table(
            regexp_replace(lower(coalesce(nullif(trim(p_question), ''), '')), '[^[:alnum:]]+', ' ', 'g'), '\s+') as parts(token)
          where char_length(parts.token) >= 3 limit 12) as tokens), '')) as query,
        case p_tier when 'premium' then 2 when 'standard' then 1 else 0 end as max_rank
    ), fiches as (
      select k.id, k.title, k.kind, k.body, k.created_at,
        to_tsvector('french', concat_ws(' ', k.title, k.chapter, k.keywords, k.body)) as document
      from public.ai_knowledge as k where k.active and k.level_id = p_level_id
        and case k.access_tier::text when 'premium' then 2 when 'standard' then 1 else 0 end <= (select max_rank from params)
    )
    select f.id, f.title, f.kind, left(f.body, 5000) from fiches f cross join params p
    where (p.query <> ''::tsquery and f.document @@ p.query)
      or (nullif(trim(p_question), '') is not null and f.title ilike '%' || left(trim(p_question), 100) || '%')
    order by ts_rank_cd(f.document, p.query) desc, f.created_at desc limit least(greatest(coalesce(p_limit, 3), 1), 5);
    $f$;`);
  await db.exec(readFileSync(new URL("../supabase/migrations/20270111_cours_clair.sql", import.meta.url), "utf8"));
});

test("lecture : fichier correct, valeurs par défaut et texte nettoyé", () => {
  const r = lu([lecon({ classes: ["3eme", "TLE_D", "3EME"], contenu: `  ${TEXTE}\r\n\r\n\r\n\r\nSi 2 < 3, alors x > 1.  ` })]);
  assert.ok(r.ok);
  const [l] = r.lecons;
  assert.deepEqual([l.level_ids, l.subject_id, l.genre, l.offre, l.chapitre], [[1, 7], 1, "cours", "gratuit", null]);
  assert.equal(l.contenu, `${TEXTE}\n\nSi 2 < 3, alors x > 1.`);
});

test("lecture : une seule erreur refuse tout le fichier", () => {
  for (const faux of [
    { id: "" }, { id: "A B" }, { id: "x|y|z" }, { id: "3e-maths-1" }, { classes: [] }, { classes: "3EME" }, { classes: ["9EME"] },
    { concours: ["cafop"] }, { classes: undefined }, { classes: undefined, concours: [] }, { classes: undefined, concours: ["inconnu"] }, { matiere: "magie" }, { titre: "" }, { type: "consignes" }, { offre: "vip" }, { contenu: "court" }, { contenu: "x".repeat(5001) },
    { source: undefined }, { mots_cles: "texte" }, { mots_cles: [3] },
  ]) assert.equal(lu([lecon(), lecon({ id: "autre", ...faux })]).ok, false, JSON.stringify(faux));
  for (const t of ["", "{}", "[]", "[null]", "<html>"]) assert.equal(lireCours(t, "clair", NIVEAUX, MATIERES).ok, false, t);
});

test("lecture : un contenu payant est refusé sur Clair et accepté par fichier", () => {
  const payant = [lecon({ offre: "premium" })];
  const r = lu(payant);
  assert.ok(!r.ok && /Clair est public/.test(r.erreurs[0]));
  assert.equal(lu(payant, "fichier").ok, true);
});

test("téléchargement : fichier absent ou trop gros", async () => {
  const avec = (r: Response) => telechargerClair("cours.json", 10, (async () => r) as any);
  assert.match(((await avec(new Response("", { status: 404 }))) as any).erreur, /cours\.json n'est pas encore publié/);
  assert.equal((await avec(new Response("x".repeat(11)))).ok, false);
});

test("validation : sans effet avant, exacte, puis mise à jour, retrait et réactivation", async () => {
  await importer([lecon({ titre: "Thalès fictif" }), lecon({ id: "tle-fr", classes: ["TLE_C", "TLE_D"], matiere: "francais", titre: "Argumenter" })]);
  assert.deepEqual(await statuts(), { "3e-maths-1": "nouvelle", "tle-fr": "nouvelle" });
  assert.deepEqual(await chercher("Thalès"), []);
  const vues = await etat();
  await assert.rejects(valider([vues[0], { ...vues[1], empreinte: "autre" }]), /LECON_CHANGEE/);
  assert.equal((await lire("select count(*)::int n from ai_knowledge"))[0].n, 1); // rien n'est validé à moitié
  assert.equal(await valider(vues), 2);
  assert.equal(await valider(vues), 2); // double clic : aucun doublon
  assert.equal((await lire("select count(*)::int n from ai_knowledge"))[0].n, 4);
  assert.deepEqual(await statuts(), { "3e-maths-1": "identique", "tle-fr": "identique" });
  // Le nom de la matière suffit, et chaque classe ne voit que ses leçons.
  assert.deepEqual(await chercher("cours de mathématiques"), ["Thalès fictif"]);
  assert.deepEqual(await chercher("un cours de français", "gratuit", 7), ["Argumenter"]);
  assert.deepEqual(await chercher("un cours de français", "gratuit", 5), []);

  // Clair change : le tuteur garde l'ancien texte jusqu'à la nouvelle validation.
  await importer([lecon({ titre: "Thalès corrigé" })]);
  assert.deepEqual(await statuts(), { "3e-maths-1": "modifiee", "tle-fr": "retiree" });
  assert.deepEqual(await chercher("Thalès"), ["Thalès fictif"]);
  await assert.rejects(valider([vues.find((l) => l.id === "3e-maths-1")]), /LECON_CHANGEE/);
  await valider((await etat()).filter((l) => l.statut === "modifiee"));
  assert.deepEqual(await chercher("Thalès"), ["Thalès corrigé"]);
  assert.equal((await lire("select clair_desactiver('clair', 'tle-fr') n"))[0].n, 2);
  assert.deepEqual(await statuts(), { "3e-maths-1": "identique" });

  // Une classe retirée d'une leçon ne la voit plus ; une leçon désactivée peut être validée de nouveau.
  await importer([lecon({ titre: "Thalès corrigé" }), lecon({ id: "tle-fr", classes: ["TLE_D"], matiere: "francais", titre: "Argumenter" })]);
  assert.equal((await statuts())["tle-fr"], "desactivee");
  await valider((await etat()).filter((l) => l.id === "tle-fr"));
  assert.deepEqual([await chercher("argumenter", "gratuit", 6), await chercher("argumenter", "gratuit", 7)], [[], ["Argumenter"]]);
  // La fiche écrite à la main n'a jamais bougé.
  assert.deepEqual(await chercher("les volcans"), ["Fiche existante"]);
});

test("offres : un contenu Premium envoyé par fichier reste invisible aux autres offres", async () => {
  await importer([lecon({ id: "sujet-blanc", titre: "Sujet blanc", type: "exercice", offre: "premium" })], "fichier");
  // Un fichier partiel ne retire rien aux leçons de Clair.
  assert.equal((await statuts())["3e-maths-1"], "identique");
  await valider((await etat()).filter((l) => l.origine === "fichier"));
  assert.deepEqual([await chercher("sujet blanc"), await chercher("sujet blanc", "standard"), await chercher("sujet blanc", "premium")], [[], [], ["Sujet blanc"]]);
  await assert.rejects(db.query("select clair_importer('clair', $1::jsonb)",
    [JSON.stringify([{ id: "pirate", level_ids: [1], concours_ids: [], subject_id: 1, titre: "Titre", genre: "cours", offre: "premium", contenu: TEXTE, source: "Auteur" }])]), /clair_payant_par_fichier/);
});

test("accès : serveur seulement, jamais le navigateur", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    for (const q of ["clair_importer('clair','[]')", "clair_etat()", "clair_valider('[]',null)", "clair_desactiver('clair','x')"])
      await assert.rejects(db.query(`select ${q}`), /permission denied/, q);
    await assert.rejects(db.query("select * from clair_propositions"), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  assert.equal(await valider([]), 0);
  assert.ok((await etat()).length > 0);
  await db.exec("reset role");
});

// Les fichiers tirés de Clair ne sont pas dans le dépôt public : test local seulement.
const local = (f: string) => new URL(`../cours-clair/${f}`, import.meta.url);
test("fichiers de départ tirés de Clair", { skip: !existsSync(local("cours.json")) }, async () => {
  for (const [f, origine, n] of [["cours.json", "clair", 34], ["cours-payants.json", "fichier", 28]] as const)
    assert.equal(await importer(JSON.parse(readFileSync(local(f), "utf8")), origine), n);
  const nouvelles = (await etat()).filter((l) => l.statut === "nouvelle" || l.statut === "modifiee");
  await valider(nouvelles);
  assert.ok((await chercher("Explique-moi le théorème de Pythagore")).some((t) => t.startsWith("Les bases pour le BEPC")));
  // La bonne fiche doit arriver en premier, même sans accents et avec des mots généraux autour.
  for (const [question, debut, niveau] of [
    ["Explique-moi le théorème de Pythagore", "Les bases pour le BEPC", 1], ["theoreme de thales stp", "Les bases pour le BEPC", 1],
    ["cours de francais", "Lire, argumenter", 1], ["Donne-moi un cours de français", "Lire, argumenter", 1],
    ["c'est quoi la digestion", "Le vivant", 1], ["aide moi à calculer une masse volumique", "Observer et expliquer", 1],
    ["comment écrire un texte argumentatif", "Lire, argumenter", 1], ["Explique les nombres complexes", "Consolider les méthodes", 7],
    ["comment diluer une solution", "Comprendre les phénomènes", 7], ["cours d’histoire", "Lire les dynamiques", 7],
  ] as const) {
    const [premier] = await lire("select title from search_knowledge_for_tier($1, $2, 3, 'gratuit')", [niveau, question]);
    assert.ok(premier?.title.startsWith(debut), `${question} -> ${premier?.title}`);
  }
  assert.deepEqual(await chercher("bonjour"), []);
  assert.ok((await chercher("cours de philosophie", "gratuit", 7)).some((t) => t.startsWith("Construire une pensée")));
  assert.ok((await chercher("exercice de maths", "gratuit")).every((t) => !/Exercices corrigés|Sujet d’entraînement/.test(t)));
});

test("quiz joint : seulement dans un fichier de leçons numérotées", () => {
  const base = { id: "abc-1", classes: ["3EME"], matiere: "maths", titre: "Titre", contenu: "x".repeat(40), source: "Source", quiz: "Question ?\n* oui\n- non et encore non" };
  assert.equal(lu([{ ...base, numero: 1 }], "fichier").ok, true);
  assert.equal(lu([base], "fichier").ok, false, "sans numéro");
  assert.equal(lu([{ ...base, numero: 1 }], "clair").ok, false, "depuis Clair");
});
