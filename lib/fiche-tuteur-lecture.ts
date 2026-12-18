/** Le lecteur n'accepte que des fiches de cours, jamais des sujets ni des corrections. */
export const ID_FICHE_TUTEUR = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function ficheTuteurLisible(ligne: { body: string | null; publier_le?: string | null } | null, maintenant: number): ligne is { body: string; publier_le?: string | null } {
  return Boolean(ligne?.body?.trim() &&
    (ligne.publier_le == null || Date.parse(ligne.publier_le) <= maintenant));
}

export function urlFicheTuteur(id: string, conversation?: string | null) {
  const query = new URLSearchParams({ lire: id });
  if (conversation && ID_FICHE_TUTEUR.test(conversation)) query.set("c", conversation);
  return `/eleve/tuteur?${query}#lecture-cours`;
}
