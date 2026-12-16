"use server";

import { redirect } from "next/navigation";
import { facteurActif, lireCode } from "@/lib/double-verification";
import { essaiAutorise, oublierEssais } from "@/lib/limites";
import { createClient } from "@/lib/supabase/server";

export async function verifierCode(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const facteur = facteurActif(user.factors);
  if (!facteur) redirect("/admin");
  const code = lireCode(formData.get("code"));
  if (!code) redirect("/connexion/code?erreur=code");
  if (!(await essaiAutorise("codeAdmin", user.id))) redirect("/connexion/code?erreur=essais");
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: facteur, code });
  if (error) redirect("/connexion/code?erreur=code");
  await oublierEssais("codeAdmin", user.id);
  redirect("/admin");
}
