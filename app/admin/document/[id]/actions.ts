"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";

/** Corrige le titre, l'offre ou le texte. L'état publié ou verrouillé ne change pas. */
export async function modifierDocument(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/bibliotheque");
  const retour = (message: string, ok = false): never => redirect(`/admin/document/${id}?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);

  const titre = String(formData.get("title") ?? "").replace(/\s+/g, " ").trim();
  const offre = String(formData.get("access_tier") ?? "");
  const texte = String(formData.get("body") ?? "").replace(/\r\n?/g, "\n").trim();
  if (titre.length < 3 || titre.length > 200) return retour("Le titre doit contenir entre 3 et 200 caractères.");
  if (!["gratuit", "standard", "premium"].includes(offre)) return retour("Choisis une offre.");

  const admin = createAdminClient();
  const { data: actuel, error: lecture } = await admin.from("resources").select("file_path, cle_lecon").eq("id", id).maybeSingle();
  if (lecture || !actuel) return retour("Ce document est introuvable.");
  if (!texte && !actuel.file_path) return retour("Le texte ne peut pas être vide.");
  // 5 000 caractères : au-delà, le tuteur ne recevrait pas la fin de la leçon.
  if (texte.length > (actuel.cle_lecon ? 5000 : 100000)) return retour("Le texte est trop long. Rien n'a été enregistré.");

  const { error } = await admin.from("resources").update({ title: titre, access_tier: offre, body: texte || null }).eq("id", id);
  if (error) return retour("La correction n'a pas été enregistrée. Réessaie.");
  await logAdminAction({ actorId: acces.userId, action: "resource.updated", resourceType: "resources", resourceId: id, details: { title: titre, access_tier: offre } });
  revalidatePath("/admin/lecons");
  revalidatePath("/admin/bibliotheque");
  retour("Correction enregistrée.", true);
}
