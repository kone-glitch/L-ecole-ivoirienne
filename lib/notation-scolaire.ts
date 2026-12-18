// Convertit seulement les notations anciennes non ambiguës des fiches de maths.
// Les expressions complexes doivent être écrites en LaTeX par l'auteur.
const SUPER: Record<string, string> = {
  "⁰":"0", "¹":"1", "²":"2", "³":"3", "⁴":"4", "⁵":"5",
  "⁶":"6", "⁷":"7", "⁸":"8", "⁹":"9", "⁻":"-", "⁺":"+",
};
const ENTIER = "[+−-]?\\d+(?:[,.]\\d+)?";
const SEGMENT = "[A-Z]{2}";
const TOKEN = new RegExp(
  `(?<![\\p{L}\\p{N}_.:/()⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺])(?:(${ENTIER})/(\\d+(?:[,.]\\d+)?)|(${SEGMENT})/(${SEGMENT})|√(\\d+(?:[,.]\\d+)?)|([A-Za-z]|\\d+)([⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+))(?![\\p{L}\\p{N}_/^⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]|[,.]\\d)`, "gu",
);

export function notationScolaire(texte: string): string {
  const maths = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  const nombre = (s: string) => s.replace(/−/g, "-").replace(",", "{,}");
  return texte.split(maths).map((partie, i) => i % 2 ? partie :
    partie.replace(TOKEN, (_m, n, d, a, b, racine, base, puissance) =>
      n ? `$\\frac{${nombre(n)}}{${nombre(d)}}$` :
      a ? `$\\frac{${a}}{${b}}$` :
      racine ? `$\\sqrt{${nombre(racine)}}$` :
      `$${base}^{${Array.from(String(puissance), (c) => SUPER[c]).join("")}}$`)).join("");
}
