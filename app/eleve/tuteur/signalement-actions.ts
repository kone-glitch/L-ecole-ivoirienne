"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estIdentifiantReponse, estUuidSignalement, MOTIFS_SIGNALEMENT } from "@/lib/signalements-tuteur";

export async function signalerReponse(_etat: { message: string; ok: boolean }, formulaire: FormData) {
  const conversation = String(formulaire.get("c") ?? "");
  const reponse = String(formulaire.get("m") ?? "");
  const motif = String(formulaire.get("motif") ?? "");
  const non = { ok: false, message: "Le signalement n’a pas pu être envoyé." };
  if (!estUuidSignalement(conversation) || !estIdentifiantReponse(reponse) || !Object.hasOwn(MOTIFS_SIGNALEMENT, motif)) return non;
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return non;
  const { data, error } = await createAdminClient().rpc("signaler_reponse_tuteur", {
    p_student: user.id, p_conversation: conversation, p_message: reponse, p_reason: motif,
  });
  if (error || data !== true) return non;
  return { ok: true, message: "Merci, l’administration pourra relire cette réponse." };
}
