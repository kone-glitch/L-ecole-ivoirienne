import "server-only";

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

// Les réseaux mobiles et les écoles font passer beaucoup d'élèves par la même adresse IP :
// les limites par adresse restent larges, celles par compte sont serrées.
export const LIMITES = {
  connexionCompteEtAdresse: { max: 10, secondes: 15 * 60 },
  connexionCompte: { max: 50, secondes: 60 * 60 },
  connexionAdresse: { max: 300, secondes: 15 * 60 },
  motDePasseActuel: { max: 10, secondes: 15 * 60 },
  codeAdmin: { max: 10, secondes: 15 * 60 },
  inscriptionAdresse: { max: 100, secondes: 60 * 60 },
  lienParEmail: { max: 5, secondes: 60 * 60 },
  lienAdresse: { max: 100, secondes: 60 * 60 },
  smsNumero: { max: 5, secondes: 60 * 60 },
  smsAdresse: { max: 30, secondes: 60 * 60 },
} as const;

export type NomLimite = keyof typeof LIMITES;

export const TROP_D_ESSAIS = "Trop d’essais. Par sécurité, patiente un peu avant de réessayer.";

/** Empreinte non réversible sans le secret du serveur : aucune donnée personnelle n'est enregistrée. */
function empreinte(nom: NomLimite, valeur: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return createHmac("sha256", secret).update(`limite|${nom}|${valeur}`).digest("hex");
}

/** Adresse du visiteur, fournie par l'hébergeur. Vide si elle est inconnue. */
export async function adresseVisiteur(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip")?.trim() || "";
}

/**
 * Compte un essai et indique s'il est autorisé.
 * Si le compteur est indisponible, l'essai passe : une panne ne doit pas empêcher les élèves
 * de se connecter. Les protections du service de comptes restent actives.
 */
export async function essaiAutorise(nom: NomLimite, valeur: string): Promise<boolean> {
  if (!valeur) return true;
  const { max, secondes } = LIMITES[nom];
  const { data, error } = await createAdminClient().rpc("consommer_tentative", {
    p_cle: empreinte(nom, valeur),
    p_max: max,
    p_secondes: secondes,
  });
  if (error) {
    console.error("[limites] Compteur indisponible:", nom, error.code);
    return true;
  }
  return data !== false;
}

export async function oublierEssais(nom: NomLimite, valeur: string): Promise<void> {
  if (!valeur) return;
  const { error } = await createAdminClient().rpc("oublier_tentatives", { p_cle: empreinte(nom, valeur) });
  if (error) console.error("[limites] Remise à zéro impossible:", nom, error.code);
}
