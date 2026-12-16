"use server";

import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/admin-access";
import { facteurActif, lireCode } from "@/lib/double-verification";
import { essaiAutorise, oublierEssais, TROP_D_ESSAIS } from "@/lib/limites";
import { motDePasseActuelValide } from "@/lib/mot-de-passe-actuel";
import { createClient } from "@/lib/supabase/server";

export type EtatActivation = { erreur?: string; facteur?: string; image?: string; cle?: string };

const CODE_FAUX = "Ce code n’est pas bon. Attends le code suivant dans l’application, puis réessaie.";

async function compteAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  return { supabase, user };
}

/** Le mot de passe est redemandé : un appareil resté ouvert ne suffit pas pour poser le verrou d'un autre. */
export async function preparer(_avant: EtatActivation, formData: FormData): Promise<EtatActivation> {
  await getAdminContext();
  const { supabase, user } = await compteAdmin();
  if (facteurActif(user.factors)) return { erreur: "La double vérification est déjà activée." };
  const essai = await motDePasseActuelValide(supabase, user, String(formData.get("mot_de_passe") ?? ""));
  if (essai !== "ok") return { erreur: essai === "trop-essais" ? TROP_D_ESSAIS : "Mot de passe incorrect." };

  for (const f of user.factors ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Ecole Ivoirienne", friendlyName: "Administration" });
  if (error || !data) {
    console.error("[double-verification] Préparation impossible", error?.code);
    return { erreur: "Activation impossible pour le moment. Réessaie plus tard." };
  }
  const dessin = data.totp.qr_code.replace(/^data:image\/svg\+xml;utf-8,/, "");
  return { facteur: data.id, image: `data:image/svg+xml,${encodeURIComponent(dessin)}`, cle: data.totp.secret };
}

export async function confirmer(avant: EtatActivation, formData: FormData): Promise<EtatActivation> {
  await getAdminContext();
  const { supabase, user } = await compteAdmin();
  const facteur = String(formData.get("facteur") ?? "");
  if (!user.factors?.some((f) => f.id === facteur && f.status !== "verified")) return { erreur: "Recommence l’activation." };
  const code = lireCode(formData.get("code"));
  if (!code) return { ...avant, erreur: CODE_FAUX };
  if (!(await essaiAutorise("codeAdmin", user.id))) return { ...avant, erreur: TROP_D_ESSAIS };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: facteur, code });
  if (error) return { ...avant, erreur: CODE_FAUX };
  await oublierEssais("codeAdmin", user.id);
  redirect("/admin/double-verification?ok=active");
}

/** Pour changer de téléphone : le code actuel est obligatoire. */
export async function desactiver(formData: FormData) {
  await getAdminContext();
  const { supabase, user } = await compteAdmin();
  const facteur = facteurActif(user.factors);
  if (!facteur) redirect("/admin/double-verification");
  const code = lireCode(formData.get("code"));
  if (!code) redirect("/admin/double-verification?erreur=code");
  if (!(await essaiAutorise("codeAdmin", user.id))) redirect("/admin/double-verification?erreur=essais");
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: facteur, code });
  if (error) redirect("/admin/double-verification?erreur=code");
  await oublierEssais("codeAdmin", user.id);
  const { error: refus } = await supabase.auth.mfa.unenroll({ factorId: facteur });
  redirect(`/admin/double-verification?${refus ? "erreur=retrait" : "ok=retire"}`);
}
