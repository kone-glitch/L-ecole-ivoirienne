import "server-only";

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Vrai si au moins un document est publié. Les pages publiques n'annoncent des cours à lire ou à
 * télécharger que dans ce cas. En cas d'erreur, on ne promet rien.
 */
export const bibliothequeOuverte = cache(async function bibliothequeOuverte(): Promise<boolean> {
  const { count, error } = await createAdminClient()
    .from("resources")
    .select("id", { count: "exact", head: true })
    .eq("published", true);
  return !error && (count ?? 0) > 0;
});
