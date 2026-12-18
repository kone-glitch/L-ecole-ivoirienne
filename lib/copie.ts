// Copie corrigée d'un quiz ou d'un examen, et cours du jour : texte pour le tuteur et fichier pour l'appareil de l'élève.
// Rien n'est enregistré ici : la copie est fabriquée à la demande.
import katex from "katex";
import type { LigneResultat } from "./quiz.ts";

export type Copie = { titre: string; matiere?: string | null; score: number; total: number; lignes: LigneResultat[]; sujet?: string | null };

/** Au-delà, le document serait trop long pour une question au tuteur. */
export const PIECE_MAX = 20_000;
const nombre = (n: number) => Number(n).toLocaleString("fr-FR");
const lettre = (i: number) => String.fromCharCode(65 + i);

export function texteCopie(c: Copie): string {
  const lignes = [`${c.titre} (note de l'élève : ${nombre(c.score)}/${nombre(c.total)})`];
  if (c.sujet) lignes.push(`Sujet :\n${c.sujet}`);
  c.lignes.forEach((l, i) => {
    if (l.exercice && l.exercice !== c.lignes[i - 1]?.exercice) lignes.push(`EXERCICE : ${l.exercice}`);
    lignes.push(
      [
        `Question ${i + 1} : ${l.question}`,
        ...(l.ecrite ? [
          `Bonne réponse : ${l.choix[l.correct] ?? ""}`,
          `Réponse saisie par l’élève (texte) : ${l.reponse_saisie ? JSON.stringify(l.reponse_saisie) : "aucune"}`,
        ] : [
          ...l.choix.map((choix, n) => `${lettre(n)}. ${choix}`),
          `Bonne réponse : ${lettre(l.correct)}`,
          `Réponse de l'élève : ${l.choisi === null ? "aucune" : lettre(l.choisi)}`,
        ]),
        ...(l.explication ? [`Corrigé : ${l.explication}`] : []),
      ].join("\n"),
    );
  });
  return lignes.join("\n\n");
}

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// MathML : les formules s'affichent sans connexion, sans police ni style à télécharger.
function riche(texte: string): string {
  return texte
    .split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/)
    .map((p, i) => {
      if (i % 2 === 0) return echapper(p);
      const bloc = p.startsWith("$$");
      try {
        return katex.renderToString(p.slice(bloc ? 2 : 1, bloc ? -2 : -1).trim(), { output: "mathml", displayMode: bloc, throwOnError: false, strict: "ignore", trust: false });
      } catch {
        return echapper(p);
      }
    })
    .join("");
}

const STYLE = `body{max-width:720px;margin:auto;padding:20px;font:17px/1.6 system-ui,sans-serif;color:#1c2b26;background:#fff}
h1{font-size:1.5rem;line-height:1.25}h2{margin-top:2rem;font-size:1.2rem;color:#0b7a4b}h3{margin:0;font-size:.95rem;color:#0b7a4b}
p,li{white-space:pre-line;overflow-wrap:anywhere}section{margin:16px 0;padding:14px;border:1px solid #d6e3dc;border-radius:12px;break-inside:avoid}
ul{padding:0;list-style:none}li{margin:6px 0;padding:8px 10px;border:1px solid #d6e3dc;border-radius:8px}
.juste{background:#e4f4ec;border-color:#0b7a4b}.faux{background:#fdecec;border-color:#b42318}em{font-size:.85em;font-weight:700}
math{font-size:1.1em}math[display=block]{overflow-x:auto}footer{color:#5a6b64;font-size:.85rem}
article li{margin:4px 0;padding:0;border:0}ul.points{padding-left:1.4rem;list-style:disc}ol{padding-left:1.6rem}hr{margin:2rem 0;border:0;border-top:1px solid #d6e3dc}
pre{overflow-x:auto;padding:12px;border:1px solid #d6e3dc;border-radius:8px;background:#f2f8f5;font:14px/1.35 ui-monospace,Consolas,monospace}`;

const page = (titre: string, corps: string, pied: string) =>
  `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
  `<title>${echapper(titre)}</title><style>${STYLE}</style></head><body><p><b>L’École Ivoirienne</b></p><h1>${echapper(titre)}</h1>` +
  `${corps}<footer>${pied}</footer></body></html>`;

export function fichierCopie(c: Copie, date: string): string {
  const corps = c.lignes.map((l, i) => {
    const [titre, ...enonce] = l.exercice && l.exercice !== c.lignes[i - 1]?.exercice ? l.exercice.split("\n") : [];
    const exercice = titre ? `<h2>${riche(titre)}</h2>${enonce.length ? `<p>${riche(enonce.join("\n").trim())}</p>` : ""}` : "";
    const choix = l.choix.map((texte, n) => {
      const marque = n === l.correct ? ` <em>Bonne réponse${n === l.choisi ? " (la tienne)" : ""}</em>` : n === l.choisi ? " <em>Ta réponse</em>" : "";
      return `<li class="${n === l.correct ? "juste" : n === l.choisi ? "faux" : ""}">${riche(texte)}${marque}</li>`;
    });
    const reponses = l.ecrite
      ? `<p>Bonne réponse : ${riche(l.choix[l.correct] ?? "")}</p>${l.reponse_saisie ? `<p>Ta réponse : ${echapper(l.reponse_saisie)}</p>` : ""}`
      : `<ul>${choix.join("")}</ul>`;
    return (
      `${exercice}<section><h3>Question ${i + 1}</h3><p><b>${riche(l.question)}</b></p>${reponses}` +
      `${l.choisi === null ? "<p>Tu n’avais pas répondu.</p>" : ""}${l.explication ? `<p><b>Pourquoi ?</b> ${riche(l.explication)}</p>` : ""}</section>`
    );
  });
  return page(
    c.titre,
    `<p>${c.matiere ? `${echapper(c.matiere)} · ` : ""}Ta note : <b>${nombre(c.score)}/${nombre(c.total)}</b></p>` +
    `${c.sujet ? `<h2>Sujet</h2><p>${riche(c.sujet)}</p>` : ""}${corps.join("")}`,
    `Copie du ${echapper(date)}, gardée seulement sur cet appareil.`,
  );
}

// Gras, italique et code du tuteur. Les formules sont mises de côté : « * » et « _ » y ont un autre sens.
function enLigne(texte: string): string {
  const formules: string[] = [];
  const reste = texte.replace(/\u0000/g, "").replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, (f) => `\u0000${formules.push(riche(f)) - 1}\u0000`);
  return echapper(reste)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*\s][^*\n]*)\*/g, "<i>$1</i>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\u0000(\d+)\u0000/g, (_m, n) => formules[Number(n)]);
}

const TITRE = /^#{1,6}\s+(.+)$/;
const ELEMENT = /^(?:[-*•]|(\d+)[.)])\s+(.+)$/;

/** Même lecture que app/eleve/tuteur/Contenu.tsx : titres, listes et paragraphes. */
function blocs(texte: string): string {
  const lignes = texte.trim().split(/\r?\n/).map((l) => l.trim());
  let html = "";
  for (let i = 0; i < lignes.length; ) {
    const titre = TITRE.exec(lignes[i]);
    const element = ELEMENT.exec(lignes[i]);
    if (!lignes[i]) i++;
    else if (titre) {
      html += `<h2>${enLigne(titre[1])}</h2>`;
      i++;
    } else if (element) {
      const numerotee = Boolean(element[1]);
      html += numerotee ? `<ol start="${Number(element[1])}">` : `<ul class="points">`;
      for (let e = ELEMENT.exec(lignes[i]); e && Boolean(e[1]) === numerotee; e = ELEMENT.exec(lignes[i] ?? "")) {
        html += `<li>${enLigne(e[2])}</li>`;
        i++;
      }
      html += numerotee ? "</ol>" : "</ul>";
    } else {
      const debut = i++;
      while (lignes[i] && !TITRE.test(lignes[i]) && !ELEMENT.test(lignes[i])) i++;
      html += `<p>${enLigne(lignes.slice(debut, i).join("\n"))}</p>`;
    }
  }
  return html;
}

export type Cours = { titre: string; matiere: string; /** Messages du tuteur, dans l'ordre. */ reponses: string[] };

/** Cours du jour : les réponses du tuteur, avec la même présentation que la copie corrigée. */
export function fichierCours(c: Cours, date: string): string {
  const corps = c.reponses.map((reponse, i) => {
    // Le titre de la leçon est déjà en tête du fichier.
    const texte = i === 0 ? reponse.replace(/^\s*#{1,6}\s*Leçon\s*:.*(?:\n|$)/i, "") : reponse;
    const morceaux = texte.split(/\[SCHEMA\]([\s\S]*?)(?:\[\/SCHEMA\]|$)/);
    return `<article>${morceaux.map((m, n) => (n % 2 ? `<pre>${echapper(m.replace(/^\s*\n|\s+$/g, ""))}</pre>` : blocs(m))).join("")}</article>`;
  });
  return page(c.titre, `<p>${echapper(c.matiere)}</p>${corps.join("<hr>")}`, `Cours du ${echapper(date)}, gardé seulement sur cet appareil.`);
}
