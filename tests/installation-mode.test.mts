import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { estModeApplication, MODES_APPLICATION } from "../lib/mode-application.ts";

test("installation visible dans le navigateur, cachée en mode appli ou sur l’écran d’accueil iOS", () => {
  const sans = (q: string) => ({matches:q==="(display-mode: browser)"});
  assert.equal(estModeApplication(sans),false);
  assert.equal(estModeApplication(undefined),false);
  assert.equal(estModeApplication(sans,true),true);
  for (const mode of MODES_APPLICATION) assert.equal(estModeApplication((q)=>({matches:q===`(display-mode: ${mode})`})),true);
  assert.equal(estModeApplication((q)=>({matches:q==="(display-mode: fullscreen)"})),false);
});

test("le lien public et les cartes partagent le masquage avant hydratation", () => {
  const code = readFileSync(new URL("../app/InstallerApplication.tsx",import.meta.url),"utf8");
  const css = readFileSync(new URL("../app/installation-mode.css",import.meta.url),"utf8");
  assert.match(code,/<a[^>]+data-lei-install-browser>/);
  assert.match(code,/<section[^>]+data-lei-install-browser>/);
  assert.match(css,/data-lei-install-browser\] \{ display: none/);
  for(const mode of MODES_APPLICATION) assert.ok(css.includes(`(display-mode: ${mode})`));
});
