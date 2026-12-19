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

// Dans une formule sans commandes LaTeX préexistantes, 5/(x+1) est également explicite.
const NUMERIQUE = /(?<![\p{L}\p{N}_./:^])(\d+(?:[.,]\d+)?)[ \t]*\/[ \t]*\(([0-9xyz+−*×·^.,²³ \t-]{1,80})\)(?![\p{L}\p{N}_/:^()]|[ \t]*[/^_])/gu;
export function fractionsDansFormule(code: string): string {
  if (/[\\{}]/.test(code)) return code;
  const groupes = fractionsExplicites(code, false);
  return groupes.replace(NUMERIQUE, (brut, num: string, den: string, index: number) =>
    EXPRESSION.test(den.trim()) && !/[/^_][ \t]*$/.test(groupes.slice(0, index))
      ? "\\frac{" + latex(num) + "}{" + latex(den.trim()) + "}" : brut);
}
