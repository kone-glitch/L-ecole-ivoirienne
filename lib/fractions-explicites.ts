// Ne convertit que les quotients dont les deux membres sont délimités.
const QUOTIENT = /(?<![\p{L}\p{N}_./:()])\(([0-9xyz+−*×·^.,²³ \t-]{1,80})\)[ \t]*\/[ \t]*\(([0-9xyz+−*×·^.,²³ \t-]{1,80})\)(?![\p{L}\p{N}_/:^()]|[ \t]*[/^_])/gu;
const TERME = "(?:\\d+(?:[.,]\\d+)?(?:[ \\t]*[xyz])?|[xyz])(?:\\^\\d+|[²³])?";
const EXPRESSION = new RegExp("^[+\\-−]?[ \\t]*" + TERME + "(?:[ \\t]*[+\\-−*×·][ \\t]*" + TERME + ")*$", "u");

function latex(membre: string) {
  return membre.replaceAll("−", "-").replaceAll(",", "{,}").replace(/[²³]/g, (n) => n === "²" ? "^{2}" : "^{3}")
    .replace(/\^(\d+)/g, "^{$1}").replace(/[×*]/g, "\\times ").replaceAll("·", "\\cdot ");
}

export function fractionsExplicites(texte: string, entourer = true): string {
  return texte.replace(QUOTIENT, (brut, num: string, den: string, index: number) => {
    const n = num.trim();
    const d = den.trim();
    if (!EXPRESSION.test(n) || !EXPRESSION.test(d) || /[/^_][ \t]*$/.test(texte.slice(0, index))) return brut;
    const fraction = "\\frac{" + latex(n) + "}{" + latex(d) + "}";
    return entourer ? "$" + fraction + "$" : fraction;
  });
}

// Cas sans délimiteurs repérés dans les fiches : rapport de fonction et forme 0/0.
const RAPPORT = /(?<![\p{L}\p{N}_./:])([fghrq]\([xyz]\))\/([xyz])(?![\p{L}\p{N}_/^]|[ \t]*\/)/gu;
const FORME = /(?<![\p{L}\p{N}_./:])0\/0(?![\p{L}\p{N}_./:^]|[ \t]*\/)/gu;
export function rapportsExplicites(texte: string) {
  return fractionsExplicites(texte)
    .replace(RAPPORT, (_brut, n: string, d: string) => "$\\frac{" + n + "}{" + d + "}$")
    .replace(FORME, () => "$\\frac{0}{0}$");
}
