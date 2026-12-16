import assert from "node:assert/strict";
import { test } from "node:test";
import { choisirCoursClair, chercherConnaissancesClair } from "../lib/clair-knowledge.ts";
import { lireClairPrive } from "../lib/clair-prive.ts";
import { lireCours } from "../lib/ia/cours-clair.ts";

const base = { mots_cles: [], source: "Clair, catalogue privé", matiere: "maths" };
const C = [
  { ...base, id: "c1", classes: ["TLE_D"], titre: "Fractions", type: "cours", offre: "gratuit", contenu: "Les fractions simples" },
  { ...base, id: "c2", classes: ["TLE_D"], titre: "Fractions", type: "exercice", offre: "standard", contenu: "Les fractions à résoudre" },
  { ...base, id: "c3", classes: ["TLE_D"], titre: "Fractions", type: "exercice", offre: "premium", contenu: "Les fractions du bac" },
  { ...base, id: "c4", classes: ["3EME"], titre: "Fractions", type: "cours", offre: "gratuit", contenu: "Les fractions de troisième" },
] as const;
const cours = C as any;
const chercher = (o: object) => choisirCoursClair(cours, { niveau: "Terminale D", code: "TLE_D", question: "un exercice sur les fractions", tier: "gratuit", ...o }).map((c) => c.excerpt);

test("Clair privé : la bonne classe, la bonne rubrique et seulement ce qui est payé", () => {
  assert.deepEqual(chercher({}), ["Les fractions simples"]);
  assert.equal(chercher({ tier: "standard" })[0], "Les fractions à résoudre");
  assert.ok(!chercher({ tier: "standard" }).includes("Les fractions du bac"));
  assert.equal(chercher({ payees: { toutes: ["maths"], premium: [] } })[0], "Les fractions à résoudre");
  assert.ok(chercher({ payees: { toutes: ["maths"], premium: ["maths"] } }).includes("Les fractions du bac"));
  assert.deepEqual(chercher({ payees: { toutes: ["svt"], premium: ["svt"] } }), ["Les fractions simples"]);
  assert.deepEqual(chercher({ matiere: "svt" }), []);
  assert.deepEqual(chercher({ code: null }), []);
});

test("Clair privé : clé de service obligatoire, jamais de retour au site public", async () => {
  const avant = { ...process.env };
  try {
    process.env.CLAIR_API_URL = "https://clair.test/api/knowledge";
    process.env.CLAIR_SERVICE_KEY = "x".repeat(40);
    let recu: any;
    const appel = (statut: number, corps: unknown) => (async (u: URL, o: any) => { recu = [String(u), o.headers.Authorization]; return new Response(JSON.stringify(corps), { status: statut }); }) as any;
    assert.equal((await lireClairPrive(appel(200, { schema: 1, cours: C, programmes: [] })))?.cours.length, 4);
    assert.deepEqual(recu, ["https://clair.test/api/knowledge", `Bearer ${"x".repeat(40)}`]);
    assert.equal(await lireClairPrive(appel(401, {})), null);
    assert.equal(await lireClairPrive(appel(200, { schema: 1, cours: [{ id: 1 }], programmes: [] })), null);
    process.env.CLAIR_API_URL = "http://clair.test/api/knowledge";
    assert.equal(await lireClairPrive(appel(200, { schema: 1, cours: C, programmes: [] })), null);
    assert.deepEqual(await chercherConnaissancesClair({ niveau: "Terminale D", code: "TLE_D", question: "fractions", tier: "premium" }), []);
  } finally { process.env = avant; }
});

test("Clair privé : les leçons payantes peuvent être validées, une matière absente est laissée de côté", () => {
  const t = JSON.stringify([{ ...C[2], id: "frac-3", contenu: "Les fractions du bac, avec une correction complète." }, { ...C[0], id: "eps-1", matiere: "eps" }]);
  const lire = (prive: boolean) => lireCours(t, "clair", [{ id: 1, code: "TLE_D" }], [{ id: 1, slug: "maths" }], [], prive);
  assert.equal(lire(false).ok, false);
  const r = lire(true);
  assert.ok(r.ok && r.lecons.length === 1 && r.lecons[0].offre === "premium");
});
