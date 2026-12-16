// Leçons verrouillées, publiées à la main ou à l'heure programmée. Base en mémoire, textes fictifs.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
// @ts-ignore extension requise par Node
import { calendrier, dansHeures, lireDateHeure } from "../lib/publication-lecons.ts";
// @ts-ignore extension requise par Node
import { lireCours } from "../lib/ia/cours-clair.ts";

const sql = (dossier: string) => readFileSync(new URL(`../supabase/${dossier}/20270201_lecons_verrouillees.sql`, import.meta.url), "utf8");
let db: PGlite;
const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const agir = async (action: string, plan: unknown[]) => (await lire("select lecons_publication(1, 1, $1, $2::jsonb) n", [action, JSON.stringify(plan)]))[0].n;
const tuteur = async () => (await lire("select clair_id from ai_knowledge where active and level_id = 1 and clair_id is not null order by 1")).map((r) => r.clair_id);
const publiees = async () => (await lire("select distinct lecon_no n from resources where published and lecon_no is not null order by 1")).map((r) => r.n);

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type resource_type as enum ('cours', 'exercice', 'fiche');
    create table levels (id int primary key); insert into levels values (1), (2);
    create table subjects (id int primary key, name text); insert into subjects values (1, 'Mathématiques');
    create table resources (id uuid primary key default gen_random_uuid(), title text not null, type resource_type not null, level_id int not null,
      subject_id int, source text, access_tier access_tier not null default 'standard', published boolean not null default false, body text,
      lecon_no smallint check (lecon_no between 1 and 200));
    create table ai_knowledge (id uuid primary key default gen_random_uuid(), level_id int, subject_id int, chapter text, title text not null,
      kind text not null default 'cours', keywords text, body text not null, source text, active boolean not null default true,
      access_tier access_tier not null default 'gratuit', clair_origine text, clair_id text, clair_empreinte text, valide_le timestamptz);
    alter default privileges grant execute on functions to anon, authenticated, service_role;
    insert into resources (title, type, level_id, subject_id, published, body) values ('Ancienne fiche', 'fiche', 1, 1, true, 'texte');
    insert into ai_knowledge (level_id, subject_id, title, body) values (1, 1, 'Ancienne fiche du tuteur', 'texte');
    insert into ai_knowledge (level_id, subject_id, title, body, kind, access_tier, clair_origine, clair_id, clair_empreinte) values
      (1, 1, 'Bases · Notions', E'COURS · GRATUIT\\nA', 'cours', 'gratuit', 'clair', 'cours-0-maths-gratuit-0-0', 'x'),
      (1, 1, 'Bases · Corrigé', 'B', 'exercice', 'standard', 'clair', 'cours-0-maths-standard-1-0', 'x'),
      (1, 1, 'Bases', E'SUJET · PREMIUM\\nC', 'cours', 'premium', 'clair', 'cours-0-maths-premium-2-0', 'x'),
      (1, 1, 'Bases', E'Développer ou factoriser\\nD', 'cours', 'gratuit', 'clair', 'cours-0-maths-gratuit-3-0', 'x'),
      (2, 1, 'Bases · Notions', 'A', 'cours', 'gratuit', 'clair', 'cours-0-maths-gratuit-0-0', 'x');`);
  await db.exec(sql("migrations"));
});

test("Les leçons déjà copiées sont numérotées, verrouillées et retirées du tuteur ; le reste ne change pas", async () => {
  const l = await lire("select lecon_no n, title, access_tier o, published p from resources where cle_lecon is not null and level_id = 1 order by lecon_no, access_tier");
  assert.deepEqual(l.map((x) => [x.n, x.title, x.o, x.p]), [
    [1, "Bases · Notions", "gratuit", false], [1, "Bases · Corrigé", "standard", false], [1, "Bases", "premium", false],
    [2, "Bases · Développer ou factoriser", "gratuit", false],
  ]);
  assert.deepEqual(await tuteur(), []);
  assert.equal((await lire("select count(*)::int n from resources where published"))[0].n, 1);
  assert.equal((await lire("select count(*)::int n from ai_knowledge where active"))[0].n, 1);
});

test("Publier ouvre le cours et ses exercices ensemble, aux élèves et au tuteur, dans cette classe seulement", async () => {
  assert.equal(await agir("publier", [{ no: 1 }]), 3);
  assert.deepEqual(await publiees(), [1]);
  assert.equal((await tuteur()).length, 3);
  assert.equal((await lire("select count(*)::int n from resources where published and level_id = 2"))[0].n, 0);
  // Une leçon publiée ne se programme pas.
  assert.equal(await agir("programmer", [{ no: 1, le: new Date(Date.now() + 3_600_000).toISOString() }]), 0);
  assert.equal(await agir("verrouiller", [{ no: 1 }]), 3);
  assert.deepEqual(await tuteur(), []);
});

test("Une leçon programmée se publie seule, pas avant l'heure", async () => {
  const etat = async () => (await lire("select lecons_etat() e"))[0].e.find((x: any) => x.level_id === 1);
  await agir("programmer", [{ no: 2, le: new Date(Date.now() + 7_200_000).toISOString() }]);
  assert.deepEqual(await etat(), { level_id: 1, subject_id: 1, total: 2, publiees: 0, programmees: 1 });
  assert.equal((await lire("select lecons_publier_dues() n"))[0].n, 0);
  await db.exec("update resources set publier_le = now() - interval '1 second' where publier_le is not null");
  assert.equal((await lire("select lecons_publier_dues() n"))[0].n, 1);
  assert.deepEqual(await publiees(), [2]);
  assert.deepEqual(await tuteur(), ["cours-0-maths-gratuit-3-0"]);
  assert.deepEqual(await etat(), { level_id: 1, subject_id: 1, total: 2, publiees: 1, programmees: 0 });
  await assert.rejects(agir("programmer", [{ no: 1, le: new Date(Date.now() - 1000).toISOString() }]), /DATE/);
  await assert.rejects(agir("programmer", [{ no: 1 }]), /DATE/);
  await assert.rejects(agir("ouvrir", [{ no: 1 }]), /ACTION/);
});

test("Aucun autre écran ne rend au tuteur une leçon verrouillée ; une leçon supprimée lui est retirée", async () => {
  await db.exec("update ai_knowledge set active = true where clair_id = 'cours-0-maths-gratuit-0-0'");
  assert.ok(!(await tuteur()).includes("cours-0-maths-gratuit-0-0"));
  // Nouvelle leçon envoyée par fichier : verrouillée, puis connue du tuteur à la publication, puis corrigée.
  await db.exec("insert into resources (title, type, level_id, subject_id, body, lecon_no, cle_lecon) values ('Fractions', 'cours', 1, 1, 'ancien', 3, 'fractions-1')");
  assert.ok(!(await tuteur()).includes("fractions-1"));
  await agir("publier", [{ no: 3 }]);
  await db.exec("update resources set body = 'corrigé' where cle_lecon = 'fractions-1'");
  assert.deepEqual(await lire("select body from ai_knowledge where clair_id = 'fractions-1' and active"), [{ body: "corrigé" }]);
  await db.exec("delete from resources where cle_lecon = 'fractions-1'");
  assert.ok(!(await tuteur()).includes("fractions-1"));
});

test("Un visiteur ou un élève ne peut ni publier ni programmer", async () => {
  for (const role of ["anon", "authenticated"])
    for (const f of ["lecons_publication(integer, integer, text, jsonb)", "lecons_publier_dues()", "lecons_etat()"])
      assert.equal((await lire("select has_function_privilege($1, $2, 'execute') p", [role, f]))[0].p, false, `${role} ${f}`);
});

test("Dates : heure d'Abidjan, valeurs fausses refusées, une leçon par jour d'école", () => {
  assert.equal(lireDateHeure("2026-12-18T07:00")?.toISOString(), "2026-12-18T07:00:00.000Z");
  for (const faux of ["2026-02-31T07:00", "demain", "", null, "2026-12-18T25:00"]) assert.equal(lireDateHeure(faux), null);
  assert.equal(dansHeures("2", new Date(0))?.getTime(), 7_200_000);
  assert.equal(dansHeures("5", new Date(0)), null);
  // Vendredi 18, puis lundi 21.
  assert.deepEqual(calendrier([2, 1, 3], new Date("2026-12-18T07:00Z"), "ecole"), [
    { no: 1, le: "2026-12-18T07:00:00.000Z" }, { no: 2, le: "2026-12-21T07:00:00.000Z" }, { no: 3, le: "2026-12-22T07:00:00.000Z" },
  ]);
  assert.equal(calendrier([1, 2], new Date("2026-12-18T07:00Z"), "semaine")[1].le, "2026-12-25T07:00:00.000Z");
});

test("Fichier : le numéro de leçon est lu et contrôlé", () => {
  const lu = (numero: unknown) => lireCours(JSON.stringify([{ id: "abc", classes: ["6EME"], matiere: "maths", titre: "Titre", contenu: "x".repeat(40), source: "Source", numero }]),
    "fichier", [{ id: 1, code: "6EME" }], [{ id: 1, slug: "maths" }]);
  const ok = lu(4);
  assert.ok(ok.ok && ok.lecons[0].numero === 4);
  for (const faux of [0, 201, 1.5, "4"]) assert.equal(lu(faux).ok, false);
});

test("Le retour en arrière s'applique et rend les leçons au tuteur", async () => {
  await db.exec(sql("rollback"));
  assert.equal((await tuteur()).length, 4);
});
