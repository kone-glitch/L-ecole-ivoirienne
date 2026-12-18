export const MOTIFS_SIGNALEMENT = {
  incorrect: "Erreur dans la réponse",
  inapproprie: "Réponse inappropriée",
  donnees: "Informations personnelles",
  autre: "Autre problème",
} as const;

export const estUuidSignalement = (valeur: string) =>
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(valeur);

export const estIdentifiantReponse = (valeur: string) =>
  estUuidSignalement(valeur) || /^\d{1,19}$/.test(valeur);
