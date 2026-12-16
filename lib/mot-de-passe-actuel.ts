import "server-only";

import { essaiAutorise, oublierEssais } from "@/lib/limites";
import { createClient as clientSansSession } from "@supabase/supabase-js";
import { sessionAvecCode } from "@/lib/double-verification";
import { createClient } from "@/lib/supabase/server";

/** Vérifie le mot de passe actuel avant un changement sensible, avec un nombre d'essais limité. */
export async function motDePasseActuelValide(
  supabase: Awaited<ReturnType<typeof createClient>>,
  utilisateur: { id: string; email?: string },
  motDePasse: string,
): Promise<"ok" | "incorrect" | "trop-essais"> {
  if (!motDePasse || !utilisateur.email) return "incorrect";
  if (!(await essaiAutorise("motDePasseActuel", utilisateur.id))) return "trop-essais";
  // Une session ouverte avec le code de sécurité ne doit pas être remplacée par une session plus faible.
  const { data: { session } } = await supabase.auth.getSession();
  const avecCode = sessionAvecCode(session?.access_token);
  const client = avecCode
    ? clientSansSession(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : supabase;
  const { data, error } = await client.auth.signInWithPassword({
    email: utilisateur.email,
    password: motDePasse,
  });
  if (avecCode && data.session) await client.auth.signOut({ scope: "local" });
  if (error || data.user?.id !== utilisateur.id) return "incorrect";
  await oublierEssais("motDePasseActuel", utilisateur.id);
  return "ok";
}
