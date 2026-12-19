"use server";

import { fournisseurSasPay } from "@/lib/paiement-saspay";
import { libererAncienPaiement, ouvrirCheckout, type ResultatPaiement } from "@/lib/paiement-demarrage";
import { modeSasPay, saspayEstConfigure } from "@/lib/saspay";
import { ERREURS_SPECIAL, lireDemande, type Devis } from "@/lib/special-regles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { matieresDeClasse } from "@/lib/matieres-classe";

const refus = (error: string) => ({ ok: false as const, error });

async function utilisateur() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  return user;
}

async function matieresScolairesValides(id: string, demande: NonNullable<ReturnType<typeof lireDemande>>) {
  if (demande.parcours !== "scolaire") return true;
  const { data: profil } = await createAdminClient().from("profiles").select("role, level_id").eq("id", id).maybeSingle();
  if (profil?.role !== "student" || !profil.level_id) return false;
  const ids = new Set((await matieresDeClasse(profil.level_id)).map((m) => m.id));
  return demande.lignes.every((l) => ids.has(l.matiere));
}

export async function calculerDevis(brut: unknown): Promise<{ ok: true; devis: Devis } | { ok: false; error: string }> {
  const user = await utilisateur();
  if (!user) return refus("Connecte-toi pour continuer.");
  const demande = lireDemande(brut);
  if (!demande) return refus(ERREURS_SPECIAL.invalide);
  if (!await matieresScolairesValides(user.id, demande)) return refus(ERREURS_SPECIAL.indisponible);
  const { data, error } = await createAdminClient().rpc("special_devis", {
    p_user: user.id, p_parcours: demande.parcours, p_concours: demande.concoursId, p_lignes: demande.lignes,
  });
  const devis = data as (Devis & { erreur?: string }) | null;
  if (error || !devis) return refus("Le prix n’a pas pu être calculé. Réessaie.");
  return devis.erreur ? refus(ERREURS_SPECIAL[devis.erreur] ?? ERREURS_SPECIAL.invalide) : { ok: true, devis };
}

export async function commanderSpecial(brut: unknown, totalVu: unknown, utiliserSolde: unknown): Promise<ResultatPaiement> {
  const user = await utilisateur();
  if (!user?.email) return refus("Connecte-toi pour continuer.");
  const demande = lireDemande(brut);
  if (!demande || !Number.isSafeInteger(totalVu)) return refus(ERREURS_SPECIAL.invalide);
  if (!await matieresScolairesValides(user.id, demande)) return refus(ERREURS_SPECIAL.indisponible);

  const fournisseur = modeSasPay() && saspayEstConfigure() ? fournisseurSasPay() : null;
  const admin = createAdminClient();
  if (fournisseur) {
    const ancien = await libererAncienPaiement(user.id, fournisseur, () => false);
    if (ancien) return ancien;
  }
  const { data, error } = await admin.rpc("special_commander", {
    p_user: user.id, p_parcours: demande.parcours, p_concours: demande.concoursId, p_lignes: demande.lignes,
    p_total_vu: totalVu, p_utiliser_solde: utiliserSolde === true, p_provider: fournisseur,
  });
  const r = data as { erreur?: string; statut?: string; paiement?: string; montant?: number } | null;
  if (error || !r) {
    console.error("[special] Commande impossible", error?.code ?? "ERREUR");
    return refus("La commande n’a pas abouti. Réessaie plus tard.");
  }
  if (r.erreur) return refus(ERREURS_SPECIAL[r.erreur] ?? ERREURS_SPECIAL.invalide);
  if (r.statut === "active") return { ok: true, url: "?ok=1" };
  const { data: profil } = await admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  return ouvrirCheckout(r.paiement!, r.montant!, profil?.full_name ?? "", user.email);
}
