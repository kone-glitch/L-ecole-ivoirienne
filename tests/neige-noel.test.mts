import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const contenu = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("neige purement décorative, six flocons au maximum", () => {
  const composant = contenu("app/NeigeNoel.tsx");
  const styles = contenu("app/neige-noel.css");
  assert.match(composant, /aria-hidden="true"/);
  assert.equal((composant.match(/<span\s*\/>/g) ?? []).length, 6);
  assert.match(styles, /pointer-events:\s*none/);
  assert.match(styles, /animation:\s*lei-neige-tomber 4\.4s ease-out var\(--retard, 0s\) 1 both/);
  const delais = [...styles.matchAll(/--retard: ([\d.]+)s/g)].map((m) => Number(m[1]));
  assert.ok(delais.every((d) => d + 4.4 < 5));
  assert.match(styles, /prefers-reduced-motion:\s*reduce[\s\S]+display:\s*none/);
});

test("le givre ne remplace ni la saisie ni le bouton d’envoi", () => {
  const page = contenu("app/eleve/tuteur/page.tsx");
  const style = contenu("app/eleve/tuteur/tuteur-mobile.css");
  assert.match(page, /<form action=\{poserQuestion\}/);
  assert.match(page, /lei-dock-givre[\s\S]*?<textarea id="student-question"[\s\S]*?<BoutonEnvoyer/);
  assert.match(style, /\.lei-dock-givre:focus-within/);
  assert.match(style, /\.lei-dock-givre\s*\{[^}]*background: linear-gradient/);
  assert.doesNotMatch(contenu("app/layout.tsx"), /<NeigeNoel/);
});
