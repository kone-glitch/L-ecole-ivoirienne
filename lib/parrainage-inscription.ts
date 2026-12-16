import { normaliserTelephone } from "./telephone.ts";

export const FORMAT_CODE = /^[A-Z0-9]{4,12}$/;

export function lireCode(valeur: unknown): string | null {
  const code = String(valeur ?? "").trim().toUpperCase();
  return FORMAT_CODE.test(code) ? code : null;
}

type ResultatParrainage =
  | { ok: true; id: string | null }
  | { ok: false; erreur: string; effacerCookie?: boolean };

/** Résout une invitation sans créer de compte ni modifier le solde. */
export async function verifierParrainageInscription({
  saisie, cookie, telephone, chercherParrain, chercherTelephone,
}: {
  saisie?: unknown;
  cookie?: unknown;
  telephone: string | null;
  chercherParrain: (code: string) => Promise<{ id: string; actif: boolean } | null>;
  chercherTelephone: (id: string) => Promise<string | null>;
}): Promise<ResultatParrainage> {
  const texte = String(saisie ?? "").trim();
  const code = lireCode(texte || cookie);
  if (!code) {
    return texte
      ? { ok: false, erreur: "Le code de parrainage doit contenir de 4 à 12 lettres ou chiffres." }
      : { ok: true, id: null };
  }
  try {
    const parrain = await chercherParrain(code);
    if (!parrain?.actif) {
      return {
        ok: false,
        erreur: "Ce code de parrainage est introuvable ou inactif. Vérifie-le avant de réessayer.",
        effacerCookie: !texte,
      };
    }
    if (telephone) {
      const telephoneParrain = await chercherTelephone(parrain.id);
      if (telephoneParrain && normaliserTelephone(telephoneParrain) === telephone) {
        return { ok: false, erreur: "Tu ne peux pas utiliser ton propre code de parrainage.", effacerCookie: !texte };
      }
    }
    return { ok: true, id: parrain.id };
  } catch {
    return { ok: false, erreur: "Impossible de vérifier le parrainage. Réessaie dans un instant." };
  }
}
