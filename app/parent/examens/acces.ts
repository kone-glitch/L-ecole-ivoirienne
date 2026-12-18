import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function accesExamensParent() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion?retour=%2Fparent%2Fexamens");
  const { data: profil } = await supabase.from("profiles").select("role, full_name").eq("id", user.id).maybeSingle();
  if (profil?.role !== "parent") redirect(profil?.role === "student" ? "/eleve/examens" : "/parent");
  return { supabase, user, profil };
}
