import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const contenu = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
test("admin : le registre des grands examens se lit seul, par environnement et sans coordonnées privées", () => {
  const page = contenu("app/admin/paiements/examens/page.tsx");
  const guard = page.indexOf("await requirePrincipalAdmin()");
  assert.ok(guard >= 0 && guard < page.indexOf("const admin = createAdminClient()"));
  assert.match(page, /from\("examen_paiements"\)/);
  assert.match(page, /eq\("fournisseur", mode === "test" \? "saspay_sandbox" : "saspay"\)/);
  assert.match(page, /range\(debut, debut \+ TAILLE\)/);
  assert.match(page, /p\.montant_xof\} FCFA/);
  assert.match(page, /p\.confirme_le \? quand\(p\.confirme_le\)/);
  assert.doesNotMatch(page, /ref_checkout|ref_transaction|phone|email|\.update\(|\.delete\(|\.insert\(|from\("payments"\)/);
  assert.match(contenu("app/admin/paiements/page.tsx"), /href="\/admin\/paiements\/examens"/);
});
