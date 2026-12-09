"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

async function eleveConnecte() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  return { supabase, user };
}

export async function supprimerConversation(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const { supabase, user } = await eleveConnecte();
  await supabase.from("conversations").delete().eq("id", id).eq("student_id", user.id);
  revalidatePath("/eleve/historique");
  redirect("/eleve/historique?ok=" + encodeURIComponent("Conversation supprimée."));
}

export async function supprimerToutes() {
  const { supabase, user } = await eleveConnecte();
  await supabase.from("conversations").delete().eq("student_id", user.id);
  revalidatePath("/eleve/historique");
  redirect("/eleve/historique?ok=" + encodeURIComponent("Toutes tes conversations ont été supprimées."));
}
