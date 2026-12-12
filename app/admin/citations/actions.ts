"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createClient } from "@/lib/supabase/server";

function retour(message: string, ok = false): never {
  redirect(`/admin/citations?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

function lireCitation(formData: FormData) {
  const citation = String(formData.get("citation") ?? "").trim();
  const attribution = String(formData.get("attribution") ?? "").trim();
  const ordreTexte = String(formData.get("display_order") ?? "0").trim();
  const displayOrder = Number(ordreTexte);
  const idTexte = String(formData.get("id") ?? "").trim();
  const id = idTexte || null;

  if (citation.length < 1 || citation.length > 350) {
    retour("Une citation doit contenir de 1 à 350 caractères.");
  }
  if (attribution.length > 120) retour("La source ne doit pas dépasser 120 caractères.");
  if (!/^-?\d+$/.test(ordreTexte) || !Number.isSafeInteger(displayOrder) || Math.abs(displayOrder) > 1000000) {
    retour("L’ordre d’affichage doit être un entier valide.");
  }
  if (id && !/^[0-9a-f-]{36}$/i.test(id)) retour("La citation sélectionnée est invalide.");

  return {
    id,
    citation,
    attribution: attribution || null,
    active: formData.get("is_active") === "on",
    displayOrder,
  };
}

async function enregistrerEchecJournal(actorId: string, action: string, id: string | null, code: string | null) {
  try {
    await logAdminAction({
      actorId,
      action,
      resourceType: "site_citations",
      resourceId: id,
      result: "failure",
      details: { error: code ?? "unknown" },
    });
    return true;
  } catch {
    console.error("[citations] Échec de l’opération et du journal", code ?? "unknown");
    return false;
  }
}

export async function enregistrerCitation(formData: FormData) {
  const admin = await requirePrincipalAdmin();
  const citation = lireCitation(formData);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_site_citation", {
    p_id: citation.id,
    p_citation: citation.citation,
    p_attribution: citation.attribution,
    p_is_active: citation.active,
    p_display_order: citation.displayOrder,
  });

  if (error) {
    const journalOk = await enregistrerEchecJournal(
      admin.userId,
      citation.id ? "site.citation.update.failed" : "site.citation.create.failed",
      citation.id,
      error.code,
    );
    retour(journalOk
      ? `La citation n’a pas été enregistrée (${error.code ?? "erreur Supabase"}).`
      : "La citation n’a pas été enregistrée. La migration des citations et du journal de sécurité est absente ou incomplète.");
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin/citations");
  retour(citation.id ? "Citation mise à jour." : "Citation ajoutée.", true);
}

export async function supprimerCitation(formData: FormData) {
  const admin = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) retour("La citation sélectionnée est invalide.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_site_citation", { p_id: id });
  if (error) {
    const journalOk = await enregistrerEchecJournal(
      admin.userId,
      "site.citation.delete.failed",
      id,
      error.code,
    );
    retour(journalOk
      ? `La citation n’a pas été supprimée (${error.code ?? "erreur Supabase"}).`
      : "La citation n’a pas été supprimée. La migration des citations et du journal de sécurité est absente ou incomplète.");
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin/citations");
  retour("Citation supprimée.", true);
}
