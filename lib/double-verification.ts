type Facteur = { id?: string; factor_type?: string; status?: string };

/** Le code de l'application a-t-il été donné pour cette session ? Jeton à vérifier (getUser) avant l'appel. */
export function sessionAvecCode(jeton: string | null | undefined): boolean {
  try {
    return JSON.parse(Buffer.from((jeton ?? "").split(".")[1] ?? "", "base64url").toString("utf8"))?.aal === "aal2";
  } catch {
    return false;
  }
}

/** Application de codes déjà activée sur ce compte. */
export function facteurActif(facteurs: Facteur[] | null | undefined): string | null {
  return facteurs?.find((f) => f.status === "verified" && f.factor_type === "totp")?.id ?? null;
}

/** Double vérification activée, mais code pas encore donné : l'administration reste fermée. */
export function codeManquant(facteurs: Facteur[] | null | undefined, jeton: string | null | undefined): boolean {
  return Boolean(facteurs?.some((f) => f.status === "verified")) && !sessionAvecCode(jeton);
}

export function lireCode(valeur: unknown): string | null {
  const code = String(valeur ?? "").replace(/\s/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}
