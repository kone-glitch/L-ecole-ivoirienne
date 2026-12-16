/** N'autorise que des retours internes connus après la vérification. */
export function lireSuite(valeur: FormDataEntryValue | string | null | undefined): string | null {
  const suite = typeof valeur === "string" ? valeur : "";
  if (/^\/paiement\/choisir\?plan=\d{1,6}(&retour=%2F(eleve|parent)%2Foffres)?$/.test(suite)) return suite;
  if (/^\/parent\/offres\?plan=\d{1,6}$/.test(suite)) return suite;
  if (/^\/eleve\/special(\/paiement)?(\?choix=[\d:,]{1,400})?$/.test(suite)) return suite;
  if (suite === "/eleve" || suite === "/parent" || suite === "/candidat") return suite;
  return null;
}
