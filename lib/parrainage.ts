import "server-only";

import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifierParrainageInscription } from "@/lib/parrainage-inscription";
export { FORMAT_CODE, lireCode } from "@/lib/parrainage-inscription";

export const COOKIE_PARRAIN = "ei_parrain";
export const PRIX_MINIMUM = 200; // en dessous, le prestataire refuse le paiement

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Vérifie l'invitation avant de créer le compte, avec le code saisi ou celui du lien. */
export async function parrainDeLInscription(
  telephone: string | null,
  saisie?: unknown,
): Promise<{ ok: true; id: string | null } | { ok: false; erreur: string }> {
  const jar = await cookies();
  const admin = createAdminClient();
  const resultat = await verifierParrainageInscription({
    saisie,
    cookie: jar.get(COOKIE_PARRAIN)?.value,
    telephone,
    async chercherParrain(code) {
      const { data, error } = await admin.from("referrers")
        .select("user_id, active").eq("code", code).maybeSingle();
      if (error) throw new Error("Parrainage indisponible");
      return data ? { id: data.user_id, actif: data.active } : null;
    },
    async chercherTelephone(id) {
      const { data, error } = await admin.from("profiles").select("phone").eq("id", id).maybeSingle();
      if (error) throw new Error("Profil indisponible");
      return data?.phone ?? null;
    },
  });
  if (!resultat.ok && resultat.effacerCookie) jar.delete(COOKIE_PARRAIN);
  return resultat.ok ? resultat : { ok: false, erreur: resultat.erreur };
}

/** Code de parrainage du compte, créé à la première visite. */
export async function codeDuParrain(userId: string, nom: string | null): Promise<string> {
  const admin = createAdminClient();
  const { data: existant } = await admin.from("referrers").select("code").eq("user_id", userId).maybeSingle();
  if (existant?.code) return existant.code;

  const prefixe = (nom ?? "")
    .normalize("NFD")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase()
    .slice(0, 5);
  for (let essai = 0; essai < 6; essai++) {
    const octets = crypto.getRandomValues(new Uint8Array(4));
    const suffixe = Array.from(octets, (o) => ALPHABET[o % ALPHABET.length]).join("");
    const code = `${prefixe.length >= 2 ? prefixe : "EI"}${suffixe}`.slice(0, 12);
    const { error } = await admin.from("referrers").insert({ user_id: userId, code });
    if (!error) return code;
    if (error.code !== "23505") throw new Error("PARRAIN_CREATION");
    const { data: course } = await admin.from("referrers").select("code").eq("user_id", userId).maybeSingle();
    if (course?.code) return course.code;
  }
  throw new Error("PARRAIN_CODE_INDISPONIBLE");
}

export type Solde = { attente: number; disponible: number; verse: number; reserve: number; solde: number };

export async function soldeDuParrain(userId: string): Promise<Solde> {
  const { data } = await createAdminClient().rpc("referral_balance", { p_user: userId });
  const ligne = (Array.isArray(data) ? data[0] : data) as
    | { waiting_xof: number; available_xof: number; paid_xof: number; reserved_xof: number; balance_xof: number }
    | undefined;
  return {
    attente: Number(ligne?.waiting_xof ?? 0),
    disponible: Number(ligne?.available_xof ?? 0),
    verse: Number(ligne?.paid_xof ?? 0),
    reserve: Number(ligne?.reserved_xof ?? 0),
    solde: Number(ligne?.balance_xof ?? 0),
  };
}

/**
 * Prix réellement facturé : réduction « invité » si l'élève (ou le payeur) a été parrainé
 * et que le parrainage est actif. Toujours calculé côté serveur.
 */
export async function prixPourPayeur(
  prixBase: number,
  tier: string,
  payeurId: string,
  eleveId: string,
): Promise<{ prix: number; reductionPct: number }> {
  const admin = createAdminClient();
  const [{ data: config }, { data: reglage }, { data: profils }] = await Promise.all([
    admin.from("referral_config").select("enabled").eq("singleton", true).maybeSingle(),
    admin.from("referral_settings").select("invitee_discount_pct").eq("tier", tier).maybeSingle(),
    admin.from("profiles").select("id, referred_by").in("id", [payeurId, eleveId]),
  ]);
  const pct = Number(reglage?.invitee_discount_pct ?? 0);
  const parrain =
    profils?.find((p) => p.id === eleveId)?.referred_by ?? profils?.find((p) => p.id === payeurId)?.referred_by;
  if (!config?.enabled || !parrain || pct <= 0) return { prix: prixBase, reductionPct: 0 };

  const { data: actif } = await admin.from("referrers").select("active").eq("user_id", parrain).maybeSingle();
  if (!actif?.active) return { prix: prixBase, reductionPct: 0 };

  const prix = Math.max(PRIX_MINIMUM, Math.round((prixBase * (100 - pct)) / 100));
  return { prix: Math.min(prix, prixBase), reductionPct: pct };
}

/** Un élève sans parent rattaché ne reçoit pas d'argent : seulement des jours d'abonnement. */
export function peutRecevoirArgent(profil: { role: string; parent_id: string | null }) {
  return profil.role === "parent" || Boolean(profil.parent_id);
}

export const OPERATEURS: Record<string, string> = {
  wave: "Wave",
  orange: "Orange Money",
  mtn: "MTN MoMo",
  moov: "Moov Money",
};
