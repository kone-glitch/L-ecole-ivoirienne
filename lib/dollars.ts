// Le franc CFA est la seule monnaie des prix et des paiements. Le dollar sert à l'affichage de l'administrateur principal.

/** Parité fixe : 1 euro = 655,957 FCFA. */
const FCFA_PAR_EURO = 655.957;

export type Taux = { fcfa: number; jour: string };

/** Taux officiel du jour lu dans le fichier public de la Banque centrale européenne. Une valeur anormale est refusée. */
export function lireTaux(xml: string): Taux | null {
  const jour = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const dollars = Number(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/.exec(xml)?.[1]);
  return jour && dollars >= 0.5 && dollars <= 2 ? { fcfa: FCFA_PAR_EURO / dollars, jour } : null;
}

export const enFcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(Number(n) || 0)} FCFA`;

/** Sans taux, le montant reste en FCFA. */
export function enDollars(xof: number, taux: Taux | null): string {
  if (!taux) return enFcfa(xof);
  return `${new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format((Number(xof) || 0) / taux.fcfa)} $`;
}

export const dollarsSaisis = (xof: number, fcfaParDollar: number) => (xof / fcfaParDollar).toFixed(2).replace(".", ",");

/** Montant saisi en dollars, ramené au multiple accepté en FCFA. null : saisie illisible. */
export function versFcfa(saisie: string, fcfaParDollar: number, pas: number): number | null {
  const n = Number(saisie.trim().replace(/\s/g, "").replace(",", "."));
  return saisie.trim() && Number.isFinite(n) && n >= 0 ? Math.round((n * fcfaParDollar) / pas) * pas : null;
}
