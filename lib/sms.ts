import "server-only";
import { normaliserTelephone, variantesTelephone } from "@/lib/telephone";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Les SMS (codes de vérification) sont envoyés par Supabase via le fournisseur
 * configuré dans son tableau de bord. Tant que SMS_ACTIF ne vaut pas "1", le site
 * n'affiche aucune fonction SMS, pour ne jamais proposer un envoi qui échouerait.
 */
export function smsActif(): boolean {
  return process.env.SMS_ACTIF === "1";
}

/** Format international attendu par Supabase : +225 suivi des 10 chiffres. */
export function versE164(national: string): string {
  return `+225${national}`;
}

export function masquerTelephone(national: string): string {
  return `${national.slice(0, 2)} ·· ·· ·· ${national.slice(8)}`;
}

/** Un numéro lié à un compte administrateur ne doit jamais ouvrir de session par SMS. */
export async function numeroDAdministrateur(saisie: string): Promise<boolean> {
  const national = normaliserTelephone(saisie);
  if (!national) return false;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("role")
    .in("phone", variantesTelephone(national))
    .limit(5);
  if (error) return true; // échec fermé
  return (data ?? []).some((profil) => profil.role !== "student" && profil.role !== "parent");
}

const COOKIE_NUMERO = "ei_sms_numero";

/** Garde le numéro en attente de code côté serveur (cookie httpOnly, 10 minutes), jamais dans l'URL. */
export async function retenirNumero(national: string) {
  const { cookies } = await import("next/headers");
  (await cookies()).set(COOKIE_NUMERO, national, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
}

export async function numeroRetenu(): Promise<string | null> {
  const { cookies } = await import("next/headers");
  return normaliserTelephone((await cookies()).get(COOKIE_NUMERO)?.value ?? "");
}

export async function oublierNumero() {
  const { cookies } = await import("next/headers");
  (await cookies()).delete(COOKIE_NUMERO);
}
