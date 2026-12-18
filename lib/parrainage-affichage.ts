import { createHash } from "node:crypto";

export type CommissionInvite = { status: string; amount_xof: number; available_at: string };

export function aliasFilleul(parrain: string, filleul: string) {
  const identifiant = createHash("sha256").update(`filleul:${parrain}:${filleul}`).digest("hex").slice(0, 6).toUpperCase();
  return "Filleul " + identifiant;
}

/** Le montant n'est visible que pour une commission confirmée qui est devenue disponible. */
export function etatInvitation(c?: CommissionInvite, maintenant = Date.now()) {
  if (!c || c.status !== "valid") return { libelle: "Inscrit gratuitement", classe: "is-inscrit", montant: null };
  const date = Date.parse(c.available_at);
  if (!Number.isFinite(date) || date > maintenant) return { libelle: "Paiement confirmé", classe: "is-disponible", montant: null };
  return { libelle: "Commission disponible", classe: "is-disponible", montant: c.amount_xof };
}
