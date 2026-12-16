// Synchronisation avec Clair : catalogue public, relevé du site et journal. Base en mémoire, données fictives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { construireCatalogue, examinerClair, type SourceCatalogue } from "../lib/clair-regles.ts";
import { lireProgrammes } from "../lib/ia/programme-clair.ts";

const source: SourceCatalogue = {
  classes: [
    { id: 1, code: "3EME", name: "Troisième", cycle: "college", exam: "BEPC", is_open: true },
    { id: 2, code: "TLE_F1", name: "Terminale F1", cycle: "lycee", exam: "BAC", is_open: true },
    { id: 3, code: "2NDE", name: "Seconde", cycle: "lycee", exam: "AUCUN", is_open: false },
  ],
  matieres: [{ id: 1, slug: "maths", name: "Mathématiques" }, { id: 2, slug: "pc", name: "Physique-Chimie" }],
  liens: [{ level_id: 1, subject_id: 2 }, { level_id: 1, subject_id: 1 }],
  preparations: [
    { id: 7, slug: "cafop", nom: "Prépa CAFOP", domaine: "Enseignement", niveau: "bepc", disponible: false, programme: null, specialites: [] },
    { id: 8, slug: "infas", nom: "Prépa INFAS", domaine: "Santé", niveau: null, disponible: true, programme: "https://infas.ci/fr", specialites: ["Sage-femme"] },
  ],
  matieresConcours: [{ concours_id: 8, subject_id: 1 }, { concours_id: 8, subject_id: 1 }],
  limites: [{ tier: "premium", can_download: true }, { tier: "gratuit", can_download: false }, { tier: "standard", can_download: null }],
  specialOuvert: false,
  specialTelechargement: true,
};

test("catalogue : classes, préparations, offres et statuts", () => {
  const c = construireCatalogue(source, "2026-12-15T00:00:00Z");
  assert.deepEqual(c.classes.map((x) => [x.code, x.serie, x.examen, x.statut, x.matieres]), [
    ["3EME", null, "BEPC", "ouverte", ["maths", "pc"]], ["TLE_F1", "F1", "BAC", "ouverte", []], ["2NDE", null, null, "fermee", []],
  ]);
  assert.deepEqual(c.preparations.map((p) => [p.code, p.statut, p.matieres]), [["cafop", "verrouillee", []], ["infas", "disponible", ["maths"]]]);
  assert.deepEqual(c.offres.map((o) => [o.code, o.statut, o.contenus.length]), [["gratuit", "disponible", 1], ["standard", "disponible", 2], ["premium", "disponible", 3], ["special", "verrouillee", 1]]);
  assert.deepEqual(c.offres.at(-1)?.niveaux, ["Gratuit", "Standard", "Premium"]);
  assert.deepEqual(c.rubriques.map((r) => r.code), ["cours", "methode", "formule", "exercice", "erreurs"]);
  assert.equal(c.adresse.split("/").length, 5);
});

test("catalogue : aucune donnée financière, ni agent, ni identifiant interne", () => {
  const texte = JSON.stringify(construireCatalogue(source, "x"));
  assert.doesNotMatch(texte, /prix|price|xof|paiement|payment|solde|agent|"id"|secret/i);
  const lecture = readFileSync(new URL("../lib/clair-catalogue.ts", import.meta.url), "utf8");
  assert.doesNotMatch(lecture, /"(plans|payments|special_tarifs|subscriptions|profiles)"/);
});

test("relevé de Clair : matières inconnues, classes sans fiche et contenus payants visibles", () => {
  const html = `<script src="synchro.js" defer></script>
    <article class="resource-card" data-progress-id="0" data-class="3e" data-series="all" data-subject="physique" data-level="all">
      <div class="resource-part" data-level="gratuit"></div><div class="resource-part" data-level="standard"></div><div class="resource-part" data-level="premium"></div></article>
    <article class="resource-card" data-progress-id="1" data-class="terminale" data-series="F F2" data-subject="edhc maths" data-level="all"></article>`;
  assert.deepEqual(examinerClair(html, construireCatalogue(source, "x")), {
    fiches: 2, matieresInconnues: ["edhc"], classesSansFiche: ["Terminale F1"], payantsPublics: 2, synchro: true,
  });
});

test("programmes : les noms de matières de Clair sont reconnus", () => {
  const r = lireProgrammes(JSON.stringify([{ classe: "3EME", matiere: "physique", lecon: "Loi d’Ohm", source: "https://exemple.ci/a" }]),
    [{ id: 1, code: "3EME" }], [{ id: 2, slug: "pc" }]);
  assert.ok(r.ok && r.lecons[0].subject_id === 2);
});

test("journal : compteurs sans donnée d'élève, fermé aux navigateurs", async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create table ai_agents (id text primary key); insert into ai_agents values ('athena');
    alter default privileges grant all on tables to anon, authenticated, service_role;
    alter default privileges grant execute on functions to anon, authenticated, service_role;`);
  await db.exec(readFileSync(new URL("../supabase/migrations/20270114_clair_consultations.sql", import.meta.url), "utf8"));
  await db.exec("set role service_role");
  for (const origine of ["site", "site", "aucune"]) await db.query("select clair_noter('athena', 'Troisième', 'premium', $1)", [origine]);
  const { rows } = await db.query<any>("select origine, nombre from clair_consultations order by origine");
  assert.deepEqual(rows, [{ origine: "aucune", nombre: 1 }, { origine: "site", nombre: 2 }]);
  await assert.rejects(db.query("select clair_noter('inconnu', 'Troisième', 'premium', 'site')"));
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`reset role; set role ${role}`);
    await assert.rejects(db.query("select * from clair_consultations"), /permission denied/);
    await assert.rejects(db.query("select clair_noter('athena', 'Troisième', 'premium', 'site')"), /permission denied/);
  }
});
