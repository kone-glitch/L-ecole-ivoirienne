"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { reconcilierPaiementSasPay } from "@/lib/paiement-saspay";

const MESSAGES = {
  success: "Paiement confirmé par le prestataire : l’abonnement est activé.",
  failed: "Le prestataire indique que ce paiement a échoué.",
  pending: "Toujours en attente chez le prestataire. Réessayez dans quelques minutes.",
} as const;

/**
 * Redemande l'état réel d'un paiement au prestataire.
 * Aucune activation manuelle : seul un succès confirmé par le prestataire active l'abonnement.
 */
export async function reverifierPaiement(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "");
  const filtre = String(formData.get("statut") ?? "");
  const retour = (cle: "ok" | "erreur", message: string): never =>
    redirect(`/admin/paiements?${filtre ? `statut=${encodeURIComponent(filtre)}&` : ""}${cle}=${encodeURIComponent(message)}`);

  if (!/^[0-9a-f-]{36}$/i.test(id)) retour("erreur", "Paiement introuvable.");

  let statut: keyof typeof MESSAGES;
  try {
    statut = await reconcilierPaiementSasPay(id);
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "ERREUR";
    console.error("[admin] Revérification impossible", code);
    retour(
      "erreur",
      code === "PAIEMENT_INTROUVABLE"
        ? "Ce paiement ne peut pas être revérifié ici."
        : "La vérification n’a pas abouti. Réessayez plus tard.",
    );
  }

  await logAdminAction({
    actorId: acces.userId,
    action: "payment.rechecked",
    resourceType: "payments",
    resourceId: id,
    details: { status: statut! },
  });
  revalidatePath("/admin/paiements");
  revalidatePath("/admin");
  retour(statut! === "pending" ? "erreur" : "ok", MESSAGES[statut!]);
}
