"use server";

import { redirect } from "next/navigation";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { estUuidSignalement } from "@/lib/signalements-tuteur";

export async function examinerSignalement(formulaire: FormData) {
  await requirePrincipalAdmin();
  const id = String(formulaire.get("id") ?? "");
  if (!estUuidSignalement(id)) redirect("/admin/signalements?etat=erreur");
  const { data, error } = await createAdminClient().from("tutor_answer_reports")
    .update({ reviewed_at: new Date().toISOString() }).eq("id", id).is("reviewed_at", null).select("id").maybeSingle();
  redirect(error || !data ? "/admin/signalements?etat=erreur" : "/admin/signalements?etat=traite");
}
