/**
 * Calcul d’âge côté serveur à partir d’une date ISO (YYYY-MM-DD).
 * La date de naissance est préférable à un âge saisi : l’âge ne devient pas obsolète.
 */
export function dateNaissanceValide(valeur: unknown): { ok: true; date: string } | { ok: false; erreur: string } {
  const date = String(valeur ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, erreur: "Indique une date de naissance valide." };
  }
  const [annee, mois, jour] = date.split("-").map(Number);
  const instant = new Date(Date.UTC(annee, mois - 1, jour));
  if (
    instant.getUTCFullYear() !== annee ||
    instant.getUTCMonth() !== mois - 1 ||
    instant.getUTCDate() !== jour ||
    annee < 1900 ||
    instant.getTime() > Date.now()
  ) {
    return { ok: false, erreur: "Indique une date de naissance valide." };
  }
  return { ok: true, date };
}

export function ageAu(date: string, maintenant = new Date()): number {
  const [annee, mois, jour] = date.split("-").map(Number);
  let age = maintenant.getUTCFullYear() - annee;
  const anniversairePasEncorePasse =
    maintenant.getUTCMonth() + 1 < mois ||
    (maintenant.getUTCMonth() + 1 === mois && maintenant.getUTCDate() < jour);
  if (anniversairePasEncorePasse) age -= 1;
  return age;
}

export function estMajeur(date: string, maintenant = new Date()): boolean {
  return ageAu(date, maintenant) >= 18;
}

