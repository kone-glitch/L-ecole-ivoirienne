"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function echec(message: string): never {
  redirect(`/inscription?erreur=${encodeURIComponent(message)}`);
}

export async function inscrireParent(formData: FormData) {
  const nom = String(formData.get("full_name") ?? "").trim();
  const telephone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");

  if (!nom || !email || !telephone) echec("Nom, téléphone et email sont obligatoires.");
  if (motDePasse.length < 8) echec("Le mot de passe doit contenir au moins 8 caractères.");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password: motDePasse });
  if (error || !data.user) echec("Inscription impossible. Cet email est peut-être déjà utilisé.");

  // Le profil est créé côté serveur
  const admin = createAdminClient();
  const { error: erreurProfil } = await admin
    .from("profiles")
    .insert({ id: data.user!.id, role: "parent", full_name: nom, phone: telephone });

  if (erreurProfil) {
    await admin.auth.admin.deleteUser(data.user!.id);
    echec("Ce numéro de téléphone est déjà utilisé, ou une erreur est survenue.");
  }

  redirect("/parent");
}