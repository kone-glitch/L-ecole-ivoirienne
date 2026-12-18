"use server";

import { redirect } from "next/navigation";
import { ouvrirPaiementExamen } from "@/lib/paiement-examens";
import { accesExamensParent, UUID } from "./acces";

export async function payerExamenEnfant(formData: FormData) {
  const { supabase, user, profil } = await accesExamensParent();
  const enfant = String(formData.get("enfant") ?? "");
  const examen = String(formData.get("examen") ?? "");
  if (!UUID.test(enfant) || !UUID.test(examen)) redirect("/parent/examens?paiement=indisponible");
  const { data: lie } = await supabase.from("profiles").select("id")
    .eq("id", enfant).eq("parent_id", user.id).eq("role", "student").maybeSingle();
  if (!lie) redirect("/parent/examens?paiement=indisponible");
  const retour = `/parent/examens?enfant=${enfant}`;
  if (!user.email || !user.email_confirmed_at) redirect(`${retour}&paiement=email`);
  // La réservation revérifie ce lien côté base, avec verrou sur le profil de l’enfant.
  const url = await ouvrirPaiementExamen({
    eleve: enfant, parent: user.id, examen, email: user.email, nom: profil.full_name ?? "Parent École Ivoirienne", tarifAffiche: Number(formData.get("tarifAffiche")),
  });
  redirect(url ?? `${retour}&paiement=indisponible`);
}
