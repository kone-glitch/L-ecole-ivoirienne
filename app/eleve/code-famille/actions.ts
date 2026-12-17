"use server";

import { nouveauCodeFamille, codeFamilleValide } from "@/lib/code-famille";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function genererCodeFamille() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const admin = createAdminClient();
  const { data: profil } = await admin
    .from("profiles")
    .select("role, parent_id, family_code")
    .eq("id", user.id)
    .maybeSingle();
  if (profil?.role !== "student") redirect("/parent");
  if (profil.parent_id || codeFamilleValide(profil.family_code)) redirect("/eleve?outil=code-famille");

  for (let essai = 0; essai < 8; essai++) {
    const code = nouveauCodeFamille();
    const { data: dejaUtilise } = await admin
      .from("profiles")
      .select("id")
      .eq("family_code", code)
      .maybeSingle();
    if (dejaUtilise) continue;

    let miseAJourQuery = admin
      .from("profiles")
      .update({ family_code: code })
      .eq("id", user.id)
      .eq("role", "student")
      .is("parent_id", null)
;
    miseAJourQuery = profil.family_code
      ? miseAJourQuery.eq("family_code", profil.family_code)
      : miseAJourQuery.is("family_code", null);
    const { data: miseAJour, error } = await miseAJourQuery.select("id").maybeSingle();
    if (!error && miseAJour) redirect("/eleve?outil=code-famille");
  }

  redirect("/eleve?outil=code-famille&erreur=code-famille");
}

