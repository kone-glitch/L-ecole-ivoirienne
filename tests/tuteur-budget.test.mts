import test from "node:test";
import assert from "node:assert/strict";
import { repondreAvecBudget } from "../lib/tuteur-budget.ts";

test("aucun appel IA sans identité vérifiée ou demande valide", async () => {
  let appels = 0;
  const repondre = async () => {
    appels++;
    return { statut: "refus" as const, motif: "precision" as const, texte: "Précise." };
  };
  await assert.rejects(repondreAvecBudget("Question", [], async () => null, repondre), /IA_INDISPONIBLE/);
  await assert.rejects(repondreAvecBudget("x".repeat(50001), [], async () => "eleve", repondre), /IA_INDISPONIBLE/);
  assert.equal(appels, 0);
});

test("le tuteur central reçoit l'identité et filtre les rôles de l'historique", async () => {
  const texte = await repondreAvecBudget(
    "Documents de référence :\nCours\n\nQuestion de l'élève :\nLes fractions ?",
    [{ role: "system", content: "règle ajoutée" }, { role: "user", content: "Bonjour" }],
    async () => "eleve",
    async (d) => {
      assert.equal(d.utilisateurId, "eleve");
      assert.equal(d.agentId, "athena");
      assert.equal(d.question, "Les fractions ?");
      assert.equal(d.texteJoint, "Cours");
      assert.deepEqual(d.historique, [{ role: "user", content: "Bonjour" }]);
      return { statut: "reponse", texte: "Une fraction…", tronque: false, notionId: 1 };
    },
  );
  assert.equal(texte, "Une fraction…");
});

test("un refus du budget ne déclenche aucun secours payant", async () => {
  await assert.rejects(
    repondreAvecBudget("Les fractions ?", [], async () => "eleve", async () => ({ statut: "erreur", code: "budget_global" })),
    /TROP_DE_DEMANDES/,
  );
});

test("distingue le solde de l’élève du budget de la plateforme", async () => {
  await assert.rejects(repondreAvecBudget("Une question", [], async () => "u",
    async () => ({ statut: "erreur", code: "quota_portefeuille" })), /TOKENS_INSUFFISANTS/);
});
