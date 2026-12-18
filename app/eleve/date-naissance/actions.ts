"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { conserveRetourEleve, dateNaissanceEleve, lienDateNaissance } from "@/lib/naissance-eleve";

export async function renseignerDateNaissance(form: FormData): Promise<never> {
  const retour = conserveRetourEleve(form.get("retour"));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: profil, error: erreurProfil } = await supabase.from("profiles").select("role,birth_date").eq("id", user.id).maybeSingle();
  if (erreurProfil) redirect(lienDateNaissance(retour, "sauvegarde"));
  if (profil?.role !== "student") redirect(profil?.role === "admin" ? "/admin" : "/parent");
  if (profil.birth_date !== null) redirect(retour);
  const date = dateNaissanceEleve(form.get("birth_date"));
  if (!date) redirect(lienDateNaissance(retour, "date"));
  const { data, error } = await supabase.rpc("eleve_renseigner_date_naissance", { p_date: date });
  if (error || (data !== "enregistree" && data !== "deja")) redirect(lienDateNaissance(retour, "sauvegarde"));
  redirect(retour);
}
