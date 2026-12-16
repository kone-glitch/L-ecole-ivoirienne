"use server";

import { redirect } from "next/navigation";
import { logAdminAction } from "@/lib/admin-audit";
import { requireAdminPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";

function retour(message: string, ok = false): never {
  redirect(`/admin/messages?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function envoyerMessage(formData: FormData) {
  const acces = await requireAdminPermission("users:manage");
  const titre = String(formData.get("titre") ?? "").trim();
  const texte = String(formData.get("texte") ?? "").replace(/\r\n?/g, "\n").trim();
  const cible = String(formData.get("public"));
  const choix = (cle: string) => Number(formData.get(cle)) || null;
  if (titre.length < 3 || titre.length > 120 || texte.length < 3 || texte.length > 2000) retour("Écrivez un titre et un message.");
  if (!["tous", "eleves", "parents"].includes(cible)) retour("Choisissez les destinataires.");
  const niveau = choix("niveau");
  const matiere = choix("matiere");
  const { data, error } = await createAdminClient().rpc("messages_envoyer", {
    p_titre: titre, p_texte: texte, p_public: cible, p_level: niveau, p_subject: matiere,
  });
  if (error) retour("Le message n’a pas pu être envoyé. Réessayez.");
  if (!data) retour("Personne ne correspond à ce choix : rien n’a été envoyé.");
  await logAdminAction({ actorId: acces.userId, action: "messages.sent", resourceType: "message", details: { titre, public: cible, niveau, matiere, destinataires: data } });
  retour(`Message envoyé à ${data} compte(s).`, true);
}
