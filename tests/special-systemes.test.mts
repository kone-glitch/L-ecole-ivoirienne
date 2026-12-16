// LEI Spécial : mêmes systèmes que l'offre générale, seulement dans les matières payées. Base en mémoire, données fictives.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [SPECIAL, GRATUIT, STANDARD, EXPIRE, ADMIN, SIMPLE] = [1, 2, 3, 4, 5, 6].map(ID);
let db: PGlite;
const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const documents = async (moi: string, role = "authenticated") => {
  await db.exec(`select set_config('essai.moi', '${moi}', false); set role ${role};`);
  try { return (await lire("select id from resources order by id")).map((r) => r.id); } finally { await db.exec("reset role"); }
};
const autorise = async (e: string, m: number, offre = "standard") => (await lire("select examen_autorise($1, $2, $3::access_tier) r", [e, m, offre]))[0].r;
const cours = async (e: string) => (await lire("select subject_id from cours_matieres($1) order by 1", [e])).map((r) => r.subject_id);
const fiches = async (e: string, espace = "scolaire", concours: number | null = null) =>
  (await lire("select title from lei_cours($1, $2, $3, null, 'Parle des volcans', 5)", [e, espace, concours])).map((r) => r.title).sort();
const regler = (s: string) => db.exec(`update special_config set ${s}`);

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('essai.moi', true), '')::uuid $$;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create table profiles (id uuid primary key, role text, level_id int);
    insert into profiles values ('${SPECIAL}', 'student', 1), ('${GRATUIT}', 'student', 1), ('${STANDARD}', 'student', 1), ('${EXPIRE}', 'student', 1), ('${SIMPLE}', 'student', 1), ('${ADMIN}', 'admin', null);
    create function current_tier(p uuid) returns access_tier language sql stable security definer as $$ select (case when p = '${STANDARD}' then 'standard' else 'gratuit' end)::public.access_tier $$;
    create table ai_agents (id text primary key, min_tier access_tier);
    create table concours (id int primary key, slug text, nom text, agent_id text, publie boolean, position int, source_url text, verifie_le date);
    insert into concours values (1, 'essai', 'Essai', 'victor', true, 1, null, null);
    create table concours_matieres (concours_id int, subject_id int); create table special_agents (subject_id int, agent_id text);
    create table parcours_concours (candidat_id uuid, concours_id int, actif boolean); insert into parcours_concours values ('${SPECIAL}', 1, true);
    create table special_abonnements (client_id uuid, parcours text, level_id int, subject_id int, annule_le timestamptz, debut timestamptz, fin timestamptz);
    create table special_config (singleton boolean primary key default true, vente_ouverte boolean default false, abonnement_general_requis boolean default false);
    insert into special_config default values;
    create table levels (id int primary key, code text, name text, position int); insert into levels values (1, '3EME', 'Troisième', 1), (2, 'TLE_D', 'Terminale D', 2);
    create table subjects (id int primary key, slug text, name text); insert into subjects values (1, 'maths', 'Mathématiques'), (2, 'svt', 'SVT'), (3, 'hg', 'Histoire-Géographie');
    create table level_subjects (level_id int, subject_id int, coefficient numeric default 1); insert into level_subjects (level_id, subject_id) values (1, 1), (1, 2), (1, 3), (2, 2);
    create table ai_knowledge (id uuid primary key default gen_random_uuid(), level_id int not null references levels(id), subject_id int, chapter text, title text not null,
      kind text not null default 'cours', keywords text, body text not null, source text, active boolean not null default true, created_at timestamptz not null default now(),
      access_tier access_tier not null default 'gratuit');
    create function search_knowledge_for_tier(p_level_id integer, p_question text, p_limit integer default 3, p_tier text default 'gratuit')
      returns table(id uuid, title text, kind text, extrait text) language sql as $$ select id, title, kind, body from public.ai_knowledge $$;
    create table resources (id int, level_id int, subject_id int, published boolean, access_tier access_tier);
    insert into resources values (1, 1, 2, true, 'standard'), (2, 1, 2, true, 'premium'), (3, 1, 2, false, 'standard'), (4, 1, 1, true, 'standard'),
      (5, 2, 2, true, 'standard'), (6, 1, null, true, 'standard'), (7, 1, 3, true, 'standard');
    alter table resources enable row level security; alter table profiles enable row level security;
    create policy soi on profiles for select using (id = auth.uid());
    create policy resources_read on resources for select using (false);
    grant usage on schema auth to anon, authenticated; grant select on resources, profiles to anon, authenticated;`);
  await db.exec(sql("20270111_cours_clair.sql"));
  await db.exec(`insert into ai_knowledge (level_id, subject_id, title, body, access_tier) values
    (1, 2, 'SVT premium', 'Les volcans du monde', 'premium'), (1, 3, 'Histoire standard', 'Les volcans et la ville', 'standard'), (1, 1, 'Libre', 'Les volcans en nombres', 'gratuit');
    insert into ai_knowledge (level_id, concours_id, subject_id, title, body, access_tier) values (null, 1, 2, 'Concours premium', 'Les volcans au concours', 'premium');`);
  await db.exec(sql("20270125_special_systemes.sql"));
  // SVT payée. Histoire-Géographie payée pour un concours : elle n'ouvre rien à l'école. Maths annulée.
  await db.exec(`insert into special_abonnements values
    ('${SPECIAL}', 'scolaire', 1, 2, null, now() - interval '1 day', now() + interval '1 day'),
    ('${SPECIAL}', 'concours', null, 3, null, now() - interval '1 day', now() + interval '1 day'),
    ('${SPECIAL}', 'scolaire', 1, 1, now(), now() - interval '1 day', now() + interval '1 day'),
    ('${EXPIRE}', 'scolaire', 1, 2, null, now() - interval '9 days', now() - interval '1 day');
    update special_abonnements set niveau = 'premium';
    insert into special_abonnements values ('${SIMPLE}', 'scolaire', 1, 2, null, now() - interval '1 day', now() + interval '1 day')`);
});

test("rien ne change dans les réglages de vente", async () => {
  const [c] = await lire("select * from special_config");
  assert.deepEqual([c.vente_ouverte, c.abonnement_general_requis], [false, false]);
  assert.deepEqual([c.bibliotheque, c.quiz_examens, c.cours_du_jour, c.telechargements], [true, true, true, true]);
});

test("bibliothèque : toute la matière payée, dans sa classe, et rien d'autre", async () => {
  assert.deepEqual(await documents(SPECIAL), [1, 2]);
  assert.deepEqual(await documents(GRATUIT), []);
  assert.deepEqual(await documents(EXPIRE), []);
  assert.deepEqual(await documents(STANDARD), [1, 4, 6, 7], "l'offre générale ne change pas");
  assert.deepEqual(await documents("", "anon"), [], "la page d'accueil lit sans compte et sans erreur");
});

test("niveau Standard : la matière payée, sans les contenus Premium", async () => {
  assert.deepEqual(await documents(SIMPLE), [1]);
  assert.equal(await autorise(SIMPLE, 2), true);
  assert.equal(await autorise(SIMPLE, 2, "premium"), false);
  assert.equal(await autorise(SIMPLE, 1), false);
  assert.deepEqual(await cours(SIMPLE), [2]);
  assert.deepEqual(await fiches(SIMPLE), ["Libre"]);
  // Des jours Premium s'ajoutent à des jours Standard : le meilleur niveau compte.
  await db.exec(`insert into special_abonnements values ('${SIMPLE}', 'scolaire', 1, 2, null, now() - interval '1 hour', now() + interval '1 day', 'premium')`);
  assert.deepEqual(await documents(SIMPLE), [1, 2]);
  assert.equal(await autorise(SIMPLE, 2, "premium"), true);
  await db.exec(`delete from special_abonnements where client_id = '${SIMPLE}' and niveau = 'premium'`);
});

test("quiz, examens et cours : seulement la matière payée", async () => {
  assert.equal(await autorise(SPECIAL, 2, "premium"), true);
  assert.equal(await autorise(SPECIAL, 1), false);
  assert.equal(await autorise(SPECIAL, 3), false);
  assert.equal(await autorise(EXPIRE, 2), false);
  assert.equal(await autorise(STANDARD, 1), true);
  assert.equal(await autorise(STANDARD, 1, "premium"), false);
  assert.deepEqual(await cours(SPECIAL), [2]);
  assert.deepEqual(await cours(GRATUIT), []);
  assert.deepEqual(await cours(STANDARD), [1, 2, 3]);
});

test("fiches du tuteur : la matière payée s'ajoute, jamais dans un concours", async () => {
  assert.deepEqual(await fiches(SPECIAL), ["Libre", "SVT premium"]);
  assert.deepEqual(await fiches(GRATUIT), ["Libre"]);
  assert.deepEqual(await fiches(STANDARD), ["Histoire standard", "Libre"]);
  assert.deepEqual(await fiches(SPECIAL, "concours", 1), []);
});

test("chaque système s'éteint seul dans l'administration, sans toucher à l'offre générale", async () => {
  await regler("bibliotheque = false");
  assert.deepEqual(await documents(SPECIAL), []);
  assert.deepEqual(await fiches(SPECIAL), ["Libre"]);
  assert.equal(await autorise(SPECIAL, 2), true);
  await regler("bibliotheque = true, quiz_examens = false");
  assert.equal(await autorise(SPECIAL, 2), false);
  assert.equal(await autorise(STANDARD, 2), true);
  assert.deepEqual(await documents(SPECIAL), [1, 2]);
  await regler("quiz_examens = true, cours_du_jour = false");
  assert.deepEqual(await cours(SPECIAL), []);
  assert.deepEqual(await cours(STANDARD), [1, 2, 3]);
  await regler("cours_du_jour = true");
});

test("un élève ne peut ni lire ni demander les droits d'un autre", async () => {
  await db.exec("set role authenticated");
  await assert.rejects(lire("select special_ouvre($1, 2, 'bibliotheque')", [SPECIAL]), /permission denied/);
  await assert.rejects(lire("select * from chercher_fiches(1, null, null, 'volcans', 5, 'premium')"), /permission denied/);
  await db.exec("reset role");
});

test("le tuteur va droit à la rubrique et à la matière demandées", async () => {
  await db.exec(`insert into ai_knowledge (level_id, subject_id, title, body, kind) values
    (1, 1, 'Repère cours', 'Les triangles et leurs côtés', 'cours'), (1, 1, 'Repère exercice', 'Les triangles et leurs côtés', 'exercice'),
    (1, 1, 'Repère formule', 'Les triangles et leurs côtés', 'formule'), (1, 2, 'Repère SVT', 'Les triangles et leurs côtés', 'cours')`);
  const premier = async (q: string) => (await lire("select title from lei_cours($1, 'scolaire', null, null, $2, 1)", [GRATUIT, q]))[0]?.title;
  assert.equal(await premier("Un exercice sur les triangles"), "Repère exercice");
  assert.equal(await premier("La formule des triangles"), "Repère formule");
  assert.equal(await premier("Les triangles en SVT"), "Repère SVT");
  assert.equal(await premier("Un exercice sur les pharaons"), undefined, "rien d'inventé quand le sujet n'existe pas");
  await db.exec("delete from ai_knowledge where title like 'Repère%'");
});
