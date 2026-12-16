"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { seanceDe } from "@/lib/cours-eleve";
import { poserQuestion } from "./actions";

/** Ouvre le cours du jour. Une séance sans conversation suffit à `poserQuestion` : tout le contrôle est là-bas. */
export async function commencerCours(formData: FormData) {
  const demande = new FormData();
  demande.set("seance", String(formData.get("seance") ?? ""));
  await poserQuestion(demande);
}

export async function finirCours(formData: FormData) {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user) redirect("/connexion");
  const seance = await seanceDe(user.id, { id: String(formData.get("seance") ?? "") });
  if (!seance) redirect("/eleve/emploi-du-temps?erreur=indisponible");
  if (seance.etat !== "faite") {
    const { data: fini } = await createAdminClient().rpc("seance_finir", { p_student: user.id, p_seance: seance.id });
    if (fini !== true) redirect("/eleve/emploi-du-temps?erreur=indisponible");
  }
  redirect("/eleve/emploi-du-temps");
}
