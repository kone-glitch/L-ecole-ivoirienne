// L'hébergement refuse toute demande de plus de 4,5 Mo : la limite affichée reste juste en dessous.
export const TAILLE_MAX_PDF = 4 * 1024 * 1024;

/** Le type annoncé par le navigateur se falsifie : on vérifie aussi le début et la fin du fichier. */
export function estUnPdf(contenu: Uint8Array): boolean {
  const texte = (morceau: Uint8Array) => new TextDecoder("latin1").decode(morceau);
  return texte(contenu.subarray(0, 5)) === "%PDF-" && texte(contenu.subarray(-2048)).includes("%%EOF");
}
