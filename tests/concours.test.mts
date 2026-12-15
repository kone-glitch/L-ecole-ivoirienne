// LEI Concours : base Postgres en mémoire, données fictives. Lancer avec : npm test
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { lireEntretien, prochaineSeance, statutConcours, statutReel } from "../lib/concours/regles.ts";

const SQL = readFileSync(new URL("../supabase/migrations/20270108_lei_concours.sql", import.meta.url), "utf8");
const ID = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
let db: PGlite;
const lire = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows;
const rejoindre = async (n: number, slug: string) => (await lire("select concours_rejoindre($1, $2) r", [ID(n), slug]))[0].r;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table profiles (id uuid primary key, role text not null);
    create table ai_agents (id text primary key, department text, for_students boolean);
    insert into ai_agents select x, 'concours', true from unnest(array['victor','educa','naya','auguste','titan','spartan','sophia','justin']) x;
    insert into ai_agents values ('mercury', 'concours', false), ('athena', 'pedagogie', true);
    insert into profiles values ('${ID(1)}', 'student'), ('${ID(2)}', 'parent'), ('${ID(3)}', 'admin');
    alter default privileges grant all on tables to anon, authenticated, service_role;
    alter default privileges grant execute on functions to anon, authenticated, service_role;`);
  await db.exec(SQL);
});

test("concours : chaque concours a le tuteur imposé par le propriétaire", async () => {
  assert.deepEqual(Object.fromEntries((await lire("select slug, agent_id from concours")).map((c) => [c.slug, c.agent_id])), {
    cafop: "educa", infas: "naya", ena: "auguste", ens: "sophia",
    "police-nationale": "titan", "gendarmerie-nationale": "spartan", "fonction-publique": "justin",
  });
  for (const agent of ["athena", "mercury"])
    await assert.rejects(db.query("update concours set agent_id = $1 where slug = 'ena'", [agent]), /Agent non autorisé/);
});

test("concours : le candidat ne peut pas choisir son tuteur", async () => {
  const colonnes = (await lire("select column_name c from information_schema.columns where table_name = 'parcours_concours'")).map((x) => x.c);
  assert.ok(!colonnes.some((c) => /agent|tuteur|modele/.test(c)));
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    for (const q of ["select * from parcours_concours", "select * from concours", "update concours set agent_id = 'titan'",
      `select concours_rejoindre('${ID(1)}', 'ena')`])
      await assert.rejects(db.query(q), /permission denied/, q);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  await rejoindre(1, "ena");
  await assert.rejects(db.exec("update parcours_concours set candidat_id = gen_random_uuid()"), /permission denied/);
  await assert.rejects(db.exec("update parcours_concours set concours_id = 1"), /permission denied/);
});

test("concours : comptes existants acceptés, limite et reprise sans perte", async () => {
  assert.equal(await rejoindre(1, "cafop"), "ok");
  assert.equal(await rejoindre(1, "cafop"), "ok");
  assert.equal(await rejoindre(2, "ens"), "ok");
  assert.equal(await rejoindre(3, "ens"), "compte");
  assert.equal(await rejoindre(1, "inconnu"), "introuvable");
  assert.equal(await rejoindre(1, "ena"), "limite");
  await db.exec("update parcours_concours set objectifs = 'Réussir', actif = false where concours_id = 1");
  assert.equal(await rejoindre(1, "ena"), "ok");
  await db.exec(`update concours_reglages set max_parcours = 2`);
  assert.equal(await rejoindre(1, "cafop"), "ok");
  assert.deepEqual(await lire(`select objectifs, actif from parcours_concours where concours_id = 1`), [{ objectifs: "Réussir", actif: true }]);
  await db.exec("update concours set publie = false where slug = 'infas'");
  assert.equal(await rejoindre(2, "infas"), "introuvable");
});

test("concours : aucune information officielle sans source ni date de vérification", async () => {
  assert.equal((await lire("select count(*)::int n from concours_sessions"))[0].n, 0);
  await assert.rejects(db.exec("update concours set conditions = 'Avoir 18 ans' where id = 1"), /source_obligatoire/);
  await assert.rejects(db.exec("insert into concours_sessions (concours_id, libelle, statut) values (1, '2027', 'ouvert')"), /source_obligatoire/);
  await assert.rejects(db.exec("insert into concours_sessions (concours_id, libelle, frais_xof) values (1, '2027', 5000)"), /source_obligatoire/);
  await assert.rejects(db.exec("update concours set source_url = 'http://exemple.test' where id = 1"), /check/);
  await db.exec("update concours set conditions = 'Texte', source_url = 'https://exemple.test', verifie_le = current_date where id = 1");
  await db.exec("insert into concours_specialites (concours_id, nom) values (2, 'Infirmier')");
  await rejoindre(1, "cafop");
  await assert.rejects(db.exec("update parcours_concours set specialite_id = 1"), /foreign key/);
});

test("concours : statut affiché selon les dates", () => {
  const s = (statut: any, debut: string | null = null, fin: string | null = null) => ({ statut, debut, fin });
  assert.equal(statutReel(s("ouvert", "2027-01-01", "2027-02-01"), "2027-01-15"), "ouvert");
  assert.equal(statutReel(s("ouvert", "2027-01-01", "2027-02-01"), "2027-02-02"), "cloture");
  assert.equal(statutReel(s("ouvert", "2027-01-01", "2027-02-01"), "2026-12-31"), "a_venir");
  assert.equal(statutConcours([]), "a_confirmer");
  assert.equal(statutConcours([s("cloture"), s("annonce")]), "annonce");
});

test("concours : premier entretien et prochaine séance", () => {
  const f = new FormData();
  for (const [k, v] of [["niveau_etudes", "bac"], ["moment", "soir"], ["jour", "6"], ["jour", "2"], ["jour", "2"], ["jour", "9"], ["agent_id", "nova"]]) f.append(k, v);
  const r = lireEntretien(f);
  assert.ok(r.ok);
  assert.deepEqual(r.valeurs.jours, [2, 6]);
  assert.ok(!("agent_id" in r.valeurs));
  f.delete("jour");
  assert.equal(lireEntretien(f).ok, false);
  // Le 15/12/2026 est un mardi.
  const mardi = new Date("2026-12-15T10:00:00Z");
  assert.deepEqual(prochaineSeance([2, 6], mardi), { jour: 2, dans: 0 });
  assert.deepEqual(prochaineSeance([1], mardi), { jour: 1, dans: 6 });
  assert.equal(prochaineSeance([], mardi), null);
});

test("concours : les liaisons nommées dans le code existent en base", async () => {
  const code = readFileSync(new URL("../lib/concours/index.ts", import.meta.url), "utf8");
  const noms = [...code.matchAll(/!(\w+_fkey)/g)].map((m) => m[1]);
  assert.equal(noms.length, 5);
  await db.exec("create table concours_categories (id int primary key); alter table concours add categorie_id int");
  const migration = readFileSync(new URL("../supabase/migrations/20270113_catalogue_prepa.sql", import.meta.url), "utf8");
  assert.match(migration, /add column categorie_id integer references public\.concours_categories/);
  await db.exec("alter table concours add foreign key (categorie_id) references concours_categories(id)");
  const base = (await lire("select conname from pg_constraint where contype = 'f'")).map((c) => c.conname);
  for (const n of noms) assert.ok(base.includes(n), n);
});
