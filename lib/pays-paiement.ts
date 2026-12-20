export const PAYS_SASPAY = [
  { code: "CI", nom: "Côte d’Ivoire", indicatif: "+225" },
  { code: "BF", nom: "Burkina Faso", indicatif: "+226" },
  { code: "GN", nom: "Guinée", indicatif: "+224" },
  { code: "ML", nom: "Mali", indicatif: "+223" },
  { code: "CG", nom: "Congo-Brazzaville", indicatif: "+242" },
  { code: "CD", nom: "République démocratique du Congo", indicatif: "+243" },
  { code: "SN", nom: "Sénégal", indicatif: "+221" },
] as const;

export type PaysSasPayCode = (typeof PAYS_SASPAY)[number]["code"];

export function estPaysSasPay(value: unknown): value is PaysSasPayCode {
  return typeof value === "string" && PAYS_SASPAY.some((pays) => pays.code === value);
}

export function normaliserPaysSasPay(value: unknown): PaysSasPayCode {
  return estPaysSasPay(value) ? value : "CI";
}
