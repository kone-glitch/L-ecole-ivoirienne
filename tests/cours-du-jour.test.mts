import assert from "node:assert/strict";
import test from "node:test";
import { fichierCours } from "../lib/copie.ts";
import { choisirLecon, consigneCours, DEMANDE_COURS, infoEmploi, lireTitre, partiesDonnees, titreRepli, titresFaits } from "../lib/cours-du-jour.ts";
import { lireReponse, refusImmediat } from "../lib/ia/tuteur-classe.ts";

const PROGRAMME = ["Les fractions", "Théorème de Thalès", "Équations"];

test("choix de la leçon : en cours, puis programme validé, puis choix de l'IA", () => {
  const passees = [
    { titre: "Équations", etat: "commencee" },
    { titre: "Les fractions", etat: "faite" },
  ];
  assert.deepEqual(choisirLecon(passees, PROGRAMME), { titre: "Équations", source: "reprise" });
  assert.deepEqual(choisirLecon(passees.slice(1), PROGRAMME), { titre: "Théorème de Thalès", source: "programme" });
  assert.deepEqual(choisirLecon([], PROGRAMME), { titre: "Les fractions", source: "programme" });
  assert.deepEqual(choisirLecon(passees.slice(1), []), { titre: null, source: "libre" });
  // Reprise puis finie un autre jour : l'ancienne séance restée « commencee » ne la fait pas revenir.
  const reprise = [{ titre: "LES  FRACTIONS !", etat: "faite" }, { titre: "Les fractions", etat: "commencee" }];
  assert.equal(choisirLecon(reprise, PROGRAMME).titre, "Théorème de Thalès");
  assert.equal(choisirLecon(PROGRAMME.map((titre) => ({ titre, etat: "faite" })), PROGRAMME).source, "libre");
  // Le titre enregistré est coupé à 160 caractères.
  const long = "Les fonctions affines ".repeat(9).trim();
  assert.equal(choisirLecon([{ titre: long.slice(0, 160), etat: "faite" }], [long, "Équations"]).titre, "Équations");
  // Un titre de repli ne dit pas quelle leçon a été vue.
  const repli = titreRepli("Mathématiques", "2026-12-16");
  assert.equal(repli, "Cours du 16 décembre : Mathématiques");
  assert.equal(choisirLecon([{ titre: repli, etat: "commencee" }], []).source, "libre");
  assert.deepEqual(titresFaits([{ titre: repli, etat: "faite" }, ...reprise]), ["LES  FRACTIONS !"]);
});

test("titre lu dans la réponse", () => {
  assert.equal(lireTitre("## Leçon : Le **théorème** de Thalès\n\nObjectif"), "Le théorème de Thalès");
  assert.equal(lireTitre("**Leçon 1 : Les fractions**\ntexte"), "Les fractions");
  assert.equal(lireTitre("Bonjour.\n\n# Leçon : <script>x</script>"), "scriptx/script");
  assert.equal(lireTitre(`## Leçon : ${"a".repeat(400)}`)?.length, 160);
  assert.equal(lireTitre("Pour additionner deux fractions, il faut…"), null);
  assert.equal(lireTitre("## Leçon : ...\nsuite"), null);
});

test("consigne du cours : ordre, longueur, suite et questions", () => {
  const base = { matiere: "Mathématiques", faits: [], parties: [], offre: "standard" as const };
  const libre = consigneCours({ ...base, debut: true, lecon: { titre: null, source: "libre" }, faits: Array.from({ length: 60 }, (_, i) => `Titre${i}.`) });
  const ordre = ["objectif", "rappel", "définitions", "explication", "méthode", "exemples résolus", "erreurs fréquentes", "résumé", "exercices d'entraînement sans"].map((m) => libre.indexOf(m));
  assert.ok(ordre.every((p, i) => p > (ordre[i - 1] ?? -1)), "les parties sont dans l'ordre");
  assert.ok(libre.includes("## Leçon : ") && libre.includes("« continue »") && libre.includes("programme officiel ivoirien"));
  assert.ok(libre.includes("Titre39.") && !libre.includes("Titre40."), "liste des leçons faites bornée");
  assert.ok(consigneCours({ ...base, debut: true, lecon: { titre: "Équations", source: "programme" } }).includes("## Leçon : Équations"));
  const suite = consigneCours({ ...base, debut: false, lecon: { titre: "Équations", source: "reprise" }, parties: partiesDonnees(["## Leçon : Équations\n\n## Objectif\ntexte", "## Objectif\n## Méthode"]) });
  assert.ok(suite.includes("Leçon : Équations ; Objectif ; Méthode.") && suite.includes("Ne répète aucune partie") && suite.includes("400 mots"));
  assert.equal(refusImmediat(DEMANDE_COURS), null);
  assert.deepEqual(lireReponse("## Leçon : x"), { texte: "## Leçon : x" });
});

test("emploi du temps : jours, état des cours et rappel", () => {
  const creneaux = [
    { jour: 3, heure: "18:30:00", matiere: "Français" },
    { jour: 3, heure: "05:00:00", matiere: "Mathématiques" },
  ];
  const seances = [
    { heure: "18:30:00", matiere: "Français", etat: "a_faire", titre: null },
    { heure: "05:00:00", matiere: "Mathématiques", etat: "a_faire", titre: null },
  ];
  const maintenant = new Date("2026-12-16T10:05:00Z");
  const info = infoEmploi({ creneaux, seances, maintenant, rappeler: true });
  assert.ok(info.includes("mercredi 5 h Mathématiques ; mercredi 18 h 30 Français") && info.includes("il est 10 h 05, mercredi"));
  assert.ok(info.includes("son cours de Mathématiques, dont l'heure est passée") && info.includes("Ne refuse jamais"));
  assert.ok(info.includes("18 h 30 Français, à venir"));
  const fait = seances.map((s) => ({ ...s, etat: "faite" }));
  assert.ok(infoEmploi({ creneaux, seances: fait, maintenant, rappeler: true }).includes("Aucun rappel"));
  assert.ok(infoEmploi({ creneaux, seances, maintenant, rappeler: false }).includes("Aucun rappel"));
  assert.equal(infoEmploi({ creneaux: [], seances: [], maintenant, rappeler: true }), "");
});

test("fichier du cours : mis en forme, échappé, sans rien à charger", () => {
  const html = fichierCours(
    {
      titre: "Fractions <b>",
      matiere: "Maths & co",
      reponses: [
        "## Leçon : Fractions\n\n## Objectif\n\nCalculer **$\\frac{1}{2} * 3 * 4$ vite**.\n<script>alert(1)</script> [lien](https://exemple.test)\n\n- un\n- deux\n\n3. trois\n4. quatre\n\n$$\nx = \\href{https://exemple.test}{2}\n$$\n[SCHEMA]\n  A --> <B>\n  |\n[/SCHEMA]",
        "Réponse <img src=x onerror=alert(1)> coupée\n[SCHEMA]\nC",
      ],
    },
    "16 décembre 2026",
  );
  assert.ok(html.includes("<h1>Fractions &lt;b&gt;</h1>") && html.includes("Maths &amp; co") && html.includes("<h2>Objectif</h2>"));
  assert.ok(!html.includes("Leçon :"), "le titre n'est pas écrit deux fois");
  assert.ok(/<b><span class="katex"><math/.test(html) && html.includes('<ul class="points"><li>un</li><li>deux</li></ul>') && html.includes('<ol start="3"><li>trois</li>'));
  assert.ok(html.includes("<pre>  A --&gt; &lt;B&gt;\n  |</pre>") && html.includes("<pre>C</pre>") && !html.includes("SCHEMA"));
  assert.ok(!/<(script|img|a|link|iframe)[\s>]/.test(html) && !/<[^>]+\s(src|href|on\w+)=/.test(html));
});
