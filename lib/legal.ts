// Identité de l'éditeur et visibilité des pages légales.
// En production, les pages restent introuvables et aucun lien n'apparaît tant que l'identité est
// incomplète ou que les textes n'ont pas été validés par l'éditeur. En développement, elles sont
// visibles pour relecture, avec un bandeau « brouillon ».

export type Editeur = {
  nom: string;
  raisonSociale: string | null;
  formeJuridique: string | null;
  capital: string | null;
  rccm: string | null;
  numeroFiscal: string | null;
  siege: string | null;
  email: string | null;
  telephone: string | null;
  responsable: string | null;
  hebergeur: string | null;
  autorisationDonnees: string | null;
};

export const EDITEUR: Editeur = {
  nom: "X9 GROUP",
  raisonSociale: null,
  formeJuridique: null,
  capital: null,
  rccm: null,
  numeroFiscal: null,
  siege: null,
  email: null,
  telephone: "+225 05 08 12 35 33",
  responsable: null,
  // Nom, adresse et contact de l'hébergeur : exposé ici seulement, pour l'information légale.
  hebergeur: null,
  // Référence du récépissé ou de l'autorisation délivrés par l'autorité de protection des données.
  autorisationDonnees: null,
};

/** À passer à true uniquement après validation des textes par l'éditeur. */
export const TEXTES_VALIDES = false;
export const DATE_TEXTES = "15 décembre 2026";

// Le capital et le numéro fiscal n'existent pas pour toutes les formes : écrire alors « Sans objet ».
export function champsManquants(editeur: Editeur): (keyof Editeur)[] {
  return (Object.keys(editeur) as (keyof Editeur)[]).filter((champ) => !editeur[champ]?.trim());
}

export function textesPublies(editeur: Editeur, valides: boolean): boolean {
  return valides && champsManquants(editeur).length === 0;
}

export const LEGAL_PUBLIE = textesPublies(EDITEUR, TEXTES_VALIDES);
export const LEGAL_VISIBLE = LEGAL_PUBLIE || process.env.NODE_ENV === "development";

export const REFUS_CONDITIONS = "Accepte les conditions et la politique de confidentialité pour créer ton compte.";

/** Contrôle serveur de la case à cocher. Sans objet tant que les textes ne sont pas visibles. */
export function conditionsAcceptees(formData: FormData): boolean {
  return !LEGAL_VISIBLE || formData.get("conditions") === "on";
}
