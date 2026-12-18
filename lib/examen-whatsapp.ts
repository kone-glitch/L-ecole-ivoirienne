/** Une destination existante validée peut encore être conservée, y compris un groupe. */
export function lienWhatsAppExamen(saisie: string): string | null {
  const valeur = saisie.trim();
  const compact = valeur.replace(/[\s().-]/g, "");
  if (/^(?:\+225|00225|225)?\d{10}$/.test(compact)) return `https://wa.me/225${compact.slice(-10)}`;
  const lien = valeur.split("?")[0].replace(/\/$/, "");
  return /^https:\/\/(?:wa\.me\/[0-9]{8,15}|chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,60})$/.test(lien) ? lien : null;
}

export function numeroLocalWhatsAppExamen(lien: string): string {
  return lien.match(/^https:\/\/wa\.me\/225(\d{10})$/)?.[1] ?? "";
}
