// Catalogue LEI Prépa Concours : filtres et veille des sources, sans réseau. Lancer avec : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filtrerCatalogue, nomPrepa, type CarteCatalogue } from "../lib/concours/regles.ts";
import { adresseAutorisee, controlerSource, lignesUtiles } from "../lib/concours/veille.ts";

const carte = (x: Partial<CarteCatalogue>): CarteCatalogue =>
  ({ slug: "x", prepa: "Prépa X", nom: "X", organisme: null, niveau: null, categorie: null, icone: "general", statut: "a_confirmer", disponible: false, ...x });
const VIDE = { q: "", domaine: "", niveau: "", dispo: "" };

test("catalogue : recherche et filtres", () => {
  const cartes = [
    carte({ slug: "cafop", prepa: "Prépa CAFOP", categorie: "Enseignement", niveau: "bepc", disponible: true }),
    carte({ slug: "gendarmerie", prepa: "Prépa Gendarmerie nationale", categorie: "Sécurité et défense", niveau: "bepc" }),
    carte({ slug: "ensea", prepa: "Prépa ENSEA", organisme: "École de Statistique et d’Économie", niveau: "bac" }),
  ];
  const slugs = (f: object) => filtrerCatalogue(cartes, { ...VIDE, ...f }).map((c) => c.slug);
  assert.deepEqual(slugs({}), ["cafop", "gendarmerie", "ensea"]);
  assert.deepEqual(slugs({ q: " SECURITE  gendar" }), ["gendarmerie"]);
  assert.deepEqual(slugs({ q: "economie" }), ["ensea"]);
  assert.deepEqual(slugs({ niveau: "bepc", dispo: "non" }), ["gendarmerie"]);
  assert.deepEqual(slugs({ domaine: "Enseignement" }), ["cafop"]);
  assert.deepEqual(slugs({ dispo: "oui" }), ["cafop"]);
  assert.equal(nomPrepa({ nom: "ENA", nom_prepa: null }), "Prépa ENA");
});

test("catalogue : aucun bouton n'active une préparation verrouillée", () => {
  const code = readFileSync(new URL("../app/concours/Catalogue.tsx", import.meta.url), "utf8");
  assert.match(code, /c\.disponible \? \(\s*<Link href=\{`\/inscription-candidat/);
  assert.match(code, /<button type="button" disabled className="prepa-bouton">/);
});

test("veille : adresses publiques en https seulement", () => {
  for (const u of ["https://ena.ci/?id=1", "https://www.men-deco.org/x"]) assert.ok(adresseAutorisee(u), u);
  for (const u of ["http://ena.ci", "https://127.0.0.1/", "https://[::1]/", "https://localhost/", "https://base.internal/", "https://a:b@ena.ci/", "https://ena.ci:8443/", "file:///etc/passwd", "x"])
    assert.equal(adresseAutorisee(u), null, u);
});

test("veille : signale les nouvelles lignes sans rien inventer", async () => {
  const page = (corps: string, statut = 200, entetes: Record<string, string> = { "content-type": "text/html" }) =>
    (async () => new Response(statut >= 300 && statut < 400 ? null : corps, { status: statut, headers: entetes })) as typeof fetch;
  const u = "https://ena.ci/concours";
  assert.deepEqual(lignesUtiles("<script>concours pirate 2027</script><p>Session&nbsp;2027 ouverte</p><p>Bonjour à tous</p>"), ["Session 2027 ouverte"]);
  const un = await controlerSource(u, null, page("<p>Concours session 2026</p>"));
  assert.deepEqual([un.etat, un.nouvelles], ["premiere", []]);
  const avant = { source_url: u, ...un };
  assert.equal((await controlerSource(u, avant, page("<p>Concours session 2026</p>"))).etat, "inchange");
  const deux = await controlerSource(u, avant, page("<p>Concours session 2026</p><p>Concours session 2027 : inscriptions</p>"));
  assert.deepEqual([deux.etat, deux.nouvelles], ["change", ["Concours session 2027 : inscriptions"]]);
  // Panne : le dernier relevé est conservé. Redirection vers une adresse interne : refusée.
  for (const appel of [page("", 500), page("x", 200, { "content-type": "application/pdf" }), page("", 302, { location: "https://127.0.0.1/" })])
    assert.deepEqual(await controlerSource(u, avant, appel), { etat: "injoignable", lignes: un.lignes, nouvelles: [] });
});
