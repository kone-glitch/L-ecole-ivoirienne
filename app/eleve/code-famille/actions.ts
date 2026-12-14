"use server";

import { randomInt } from "node:crypto";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function nouveauCodeFamille() {
  return Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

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
  if (profil.parent_id || profil.family_code) redirect("/eleve");

  for (let essai = 0; essai < 8; essai++) {
    const code = nouveauCodeFamille();
    const { data: dejaUtilise } = await admin
      .from("profiles")
      .select("id")
      .eq("family_code", code)
      .maybeSingle();
    if (dejaUtilise) continue;

    const { data: miseAJour, error } = await admin
      .from("profiles")
      .update({ family_code: code })
      .eq("id", user.id)
      .eq("role", "student")
      .is("parent_id", null)
      .is("family_code", null)
      .select("id")
      .maybeSingle();
    if (!error && miseAJour) redirect("/eleve");
  }

  redirect("/eleve?erreur=code-famille");
}
