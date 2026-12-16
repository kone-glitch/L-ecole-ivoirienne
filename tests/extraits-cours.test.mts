import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { chercherExtraitsAutorises, type Offre } from "../lib/extraits-cours.ts";

const COURS = [
  { id: "p1", subject_id: 1, access_tier: "premium", published: true },
  { id: "s1", subject_id: 2, access_tier: "standard", published: true },
  { id: "g1", subject_id: 1, access_tier: "gratuit", published: true },
  { id: "g2", subject_id: 1, access_tier: "gratuit", published: false },
  { id: "p2", subject_id: 2, access_tier: "premium", published: true },
  { id: "g3", subject_id: 2, access_tier: "gratuit", published: true },
];

// Vrai client Supabase, réponses simulées : les filtres envoyés sont réellement appliqués.
function client(panne = false) {
  const json = (d: unknown, status = 200) =>
    new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  return createClient("http://localhost:1", "faux", {
    auth: { persistSession: false },
    global: {
      fetch: async (entree) => {
        const url = new URL(String(entree instanceof Request ? entree.url : entree));
        if (url.pathname.endsWith("/rpc/search_course_passages"))
          return json(COURS.map((c) => ({ id: c.id, title: c.id, extrait: c.id })));
        if (panne) return json({ code: "XX000", message: "panne" }, 400);
        const liste = (cle: string) => (url.searchParams.get(cle) ?? "").replace(/^in\.\(|\)$/g, "").split(",");
        assert.equal(url.searchParams.get("published"), "eq.true");
        return json(
          COURS.filter((c) => c.published && liste("id").includes(c.id))
            .map(({ id, access_tier, subject_id }) => ({ id, access_tier, subject_id })),
        );
      },
    },
  });
}
const chercher = async (offre: Offre, maximum = 10, panne = false, speciales = { toutes: [] as number[], premium: [] as number[] }) =>
  (await chercherExtraitsAutorises(client(panne), { niveauId: 1, question: "fractions", offre, maximum, speciales })).map((c) => c.id);

test("chaque offre ne reçoit que ses cours, dans l'ordre de pertinence", async () => {
  assert.deepEqual(await chercher("gratuit"), []);
  assert.deepEqual(await chercher("standard"), ["s1", "g1", "g3"]);
  assert.deepEqual(await chercher("premium"), ["p1", "s1", "g1", "p2", "g3"]);
});

test("le nombre d'extraits est limité après le filtre", async () => {
  assert.deepEqual(await chercher("standard", 1), ["s1"]);
});

test("LEI Spécial : tous les cours de la matière payée, aucun autre", async () => {
  assert.deepEqual(await chercher("gratuit", 10, false, { toutes: [1], premium: [1] }), ["p1", "g1"]);
  assert.deepEqual(await chercher("standard", 10, false, { toutes: [1], premium: [1] }), ["p1", "s1", "g1", "g3"]);
  assert.deepEqual(await chercher("gratuit", 10, false, { toutes: [1], premium: [] }), ["g1"], "Spécial Standard : pas les cours Premium");
});

test("offre invérifiable : aucun extrait", async () => {
  assert.deepEqual(await chercher("premium", 10, true), []);
});
