import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const id = "12345678-1234-1234-1234-123456789012";
const code = ts.transpileModule(readFileSync(new URL("../app/eleve/tuteur/actions.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
class Redirection extends Error {}

function parcours({ proprietaire = true, offre = "gratuit", echecQuestion = false, echecModele = false, echecReponse = false, tokens = null as number | null } = {}) {
  const appels: string[] = [];
  const champs: Record<string, unknown>[] = [];
  const session = {
    auth: { getUser: async () => ({ data: { user: { id: "eleve-connecte" } } }) },
    from(table: string) {
      return {
        insert() { assert.fail(`Écriture avec les droits élève : ${table}`); },
        select() { return this; },
        eq(col: string, val: unknown) {
          if (table === "conversations" && col === "student_id") assert.equal(val, "eleve-connecte");
          return this;
        },
        order() { return this; },
        async limit() { return { data: [] }; },
        async maybeSingle() { return { data: proprietaire ? { id } : null }; },
        async single() { return { data: table === "profiles" ? { role: "student", level_id: 1 } : { name: "3e" } }; },
      };
    },
  };
  const admin = {
    from(table: string) {
      return {
        insert(payload: Record<string, unknown>) {
          champs.push(payload);
          appels.push(`insert:${table}:${payload.role ?? ""}`);
          return table === "conversations" ? { select: () => ({ single: async () => ({ data: { id } }) }) }
            : { error: (payload.role === "user" ? echecQuestion : echecReponse) ? { code: "test" } : null };
        },
      };
    },
    async rpc(nom: string) {
      appels.push(nom);
      if (nom === "consume_school_wallet_exchange") return { data: "ok" };
      if (nom === "consume_ai_question") return { data: "ok" };
      if (nom === "current_tier") return { data: offre };
      return { data: [] };
    },
  };
  const mocks: Record<string, unknown> = {
    "next/navigation": { redirect: (url: string) => { throw new Redirection(url); } },
    "@/lib/supabase/server": { createClient: async () => session },
    "@/lib/supabase/admin": { createAdminClient: () => admin },
    "@/lib/portefeuille-tuteur": { lirePortefeuilleTuteur: async () => tokens === null ? { statut: "ancien" } : { statut: "actif", solde: tokens } },
    "@/lib/gemini": { demanderIA: async () => {
      appels.push("tuteur");
      if (echecModele) throw Error("IA_INDISPONIBLE");
      return "Réponse fictive";
    } },
    "@/lib/clair-knowledge": { chercherConnaissancesClair: async () => [] },
    "@/lib/extraits-cours": { chercherExtraitsAutorises: async () => [] },
  };
  const exports = {} as { poserQuestion: (form: FormData) => Promise<never> };
  runInNewContext(code, { exports, require: (nom: string) => mocks[nom], console: { error() {} } });
  const envoyer = (c = "", question = "Comment additionner des fractions ?") => {
    const form = new FormData();
    form.set("question", question);
    form.set("c", c);
    return exports.poserQuestion(form);
  };
  return { appels, champs, envoyer };
}

for (const offre of ["gratuit", "standard", "premium"]) {
  test(`une première question démarre une conversation sous l’offre ${offre}`, async () => {
    const p = parcours({ offre });
    await assert.rejects(p.envoyer(), { message: `/eleve/tuteur?c=${id}` });
    assert.equal(p.champs[0].student_id, "eleve-connecte");
    assert.equal(p.champs[1].conversation_id, id);
    assert.equal(p.champs[2].role, "assistant");
    assert.ok(p.appels.indexOf("consume_ai_question") < p.appels.indexOf("insert:conversations:"));
  });
}

test("une suite utilise la conversation vérifiée sans en créer une autre", async () => {
  const p = parcours();
  await assert.rejects(p.envoyer(id), { message: `/eleve/tuteur?c=${id}` });
  assert.equal(p.appels.includes("insert:conversations:"), false);
  assert.equal(p.champs[0].conversation_id, id);
});

test("une conversation appartenant à un autre compte ne déclenche aucune écriture ni appel IA", async () => {
  const p = parcours({ proprietaire: false });
  await assert.rejects(p.envoyer(id), e => e instanceof Redirection && decodeURIComponent(e.message).includes("plus disponible"));
  assert.deepEqual(p.appels, []);
});

test("l’échec d’écriture, de réponse ou du modèle ne laisse pas la question décomptée", async () => {
  for (const option of ["echecQuestion", "echecModele", "echecReponse"]) {
    const p = parcours({ [option]: true });
    await assert.rejects(p.envoyer(), e => e instanceof Redirection && e.message.includes("erreur="));
    assert.ok(p.appels.includes("refund_ai_question"));
  }
});

test("le portefeuille remplace le quota individuel mais vérifie le plafond commun", async () => {
  const p = parcours({ tokens: 20000 });
  await assert.rejects(p.envoyer(), /\/eleve\/tuteur\?c=/);
  assert.ok(p.appels.includes("consume_school_wallet_exchange"));
  assert.ok(!p.appels.includes("consume_ai_question"));
});

test("un portefeuille épuisé ne crée pas de conversation ni de demande IA", async () => {
  const p = parcours({ tokens: 0 });
  await assert.rejects(p.envoyer(), /minuit/);
  assert.deepEqual(p.appels, []);
});
