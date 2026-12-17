const DUREE_MAX_SECONDES = 60 * 60;

/**
 * La session vient-elle d'un lien ou d'un code de récupération utilisé depuis moins d'une heure ?
 * Une session ouverte par mot de passe ne suffit pas : sinon, une personne qui trouve un appareil
 * resté connecté pourrait changer le mot de passe sans connaître l'ancien.
 * Le jeton doit avoir été vérifié (getUser) avant l'appel.
 */
export function sessionDeRecuperation(jeton: string | null | undefined, maintenant = Date.now()): boolean {
  try {
    const contenu = JSON.parse(Buffer.from((jeton ?? "").split(".")[1] ?? "", "base64url").toString("utf8"));
    if (!Array.isArray(contenu?.amr)) return false;
    const methodes = contenu.amr as { method?: unknown; timestamp?: unknown }[];
    if (methodes.some((m) => m?.method === "password")) return false;
    const secondes = maintenant / 1000;
    return methodes.some(
      (m) =>
        (m?.method === "recovery" || m?.method === "otp") &&
        typeof m.timestamp === "number" &&
        m.timestamp <= secondes + 300 &&
        secondes - m.timestamp <= DUREE_MAX_SECONDES,
    );
  } catch {
    return false;
  }
}

/** À utiliser après vérification du jeton par Supabase Auth. */
export function sessionParMotDePasse(jeton: string | null | undefined): boolean {
  try {
    const contenu = JSON.parse(Buffer.from((jeton ?? "").split(".")[1] ?? "", "base64url").toString("utf8"));
    if (!Array.isArray(contenu?.amr)) return false;
    const methodes = contenu.amr as { method?: unknown }[];
    return methodes.some((m) => m?.method === "password")
      && !methodes.some((m) => ["recovery", "otp", "magiclink", "anonymous"].includes(String(m?.method)));
  } catch {
    return false;
  }
}
