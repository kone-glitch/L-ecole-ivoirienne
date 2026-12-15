import "server-only";

import { essaiAutorise, oublierEssais } from "@/lib/limites";
import { createClient } from "@/lib/supabase/server";

/** Vérifie le mot de passe actuel avant un changement sensible, avec un nombre d'essais limité. */
export async function motDePasseActuelValide(
  supabase: Awaited<ReturnType<typeof createClient>>,
  utilisateur: { id: string; email?: string },
  motDePasse: string,
): Promise<"ok" | "incorrect" | "trop-essais"> {
  if (!motDePasse || !utilisateur.email) return "incorrect";
  if (!(await essaiAutorise("motDePasseActuel", utilisateur.id))) return "trop-essais";
  const { data, error } = await supabase.auth.signInWithPassword({
    email: utilisateur.email,
    password: motDePasse,
  });
  if (error || data.user?.id !== utilisateur.id) return "incorrect";
  await oublierEssais("motDePasseActuel", utilisateur.id);
  return "ok";
}
