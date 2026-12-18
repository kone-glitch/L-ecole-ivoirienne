import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type PortefeuilleTuteur =
  | { statut: "ancien" | "indisponible" }
  | { statut: "actif"; plafond: number; solde: number; consommes: number };

export async function lirePortefeuilleTuteur(userId: string): Promise<PortefeuilleTuteur> {
  const { data, error } = await createAdminClient().rpc("ai_school_wallet", { p_user: userId });
  if (error) {
    // Permet de prévisualiser le code avant l'application de la migration.
    if (error.code === "PGRST202" || error.code === "42883") return { statut: "ancien" };
    console.error("[portefeuille] lecture impossible", error.code);
    return { statut: "indisponible" };
  }
  const ligne = data?.[0];
  if (!ligne || ligne.plafond == null) return { statut: "ancien" };
  const [plafond, solde, consommes] = [ligne.plafond, ligne.solde, ligne.consommes].map(Number);
  if (![plafond, solde, consommes].every(Number.isSafeInteger) || plafond < 1 || solde < 0 || solde > plafond || consommes < 0)
    return { statut: "indisponible" };
  return { statut: "actif", plafond, solde, consommes };
}
