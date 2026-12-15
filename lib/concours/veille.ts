// Veille de MERCURY, sans requête IA payante : lit la page officielle, garde les lignes utiles et signale les nouvelles.
// Elle ne modifie jamais une fiche : l'administrateur relit et décide.
const UTILE = /concours|inscription|session|candidat|épreuve|admission|communiqu|calendrier|arrêté|résultat|programme|\b20[2-9]\d\b/i;
const LIGNES_MAX = 60;

export function adresseAutorisee(brut: string): URL | null {
  try {
    const u = new URL(brut);
    const nom = /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname) && !/\.(local|internal|localhost|test|lan|home|arpa)$/i.test(u.hostname);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && nom ? u : null;
  } catch {
    return null;
  }
}

const ENTITES: Record<string, string> = { amp: "&", nbsp: " ", quot: "\"", apos: "'", rsquo: "’", eacute: "é", egrave: "è", agrave: "à", ecirc: "ê", ccedil: "ç", lt: "‹", gt: "›" };
export function lignesUtiles(html: string): string[] {
  const texte = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&#(\d{1,6});/g, (_, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : " "))
    .replace(/&([a-z]+);/gi, (_, n) => ENTITES[n.toLowerCase()] ?? " ");
  const lignes = texte.split("\n").map((l) => l.replace(/\s+/g, " ").trim().slice(0, 300)).filter((l) => l.length >= 12 && UTILE.test(l));
  return [...new Set(lignes)].slice(0, LIGNES_MAX);
}

export type Veille = { etat: "premiere" | "inchange" | "change" | "injoignable"; lignes: string[]; nouvelles: string[] };
export async function controlerSource(
  adresse: string,
  avant: { source_url: string; lignes: string[]; nouvelles: string[] } | null,
  appel: typeof fetch = fetch,
): Promise<Veille> {
  const connu = avant?.source_url === adresse && avant.lignes.length > 0 ? avant : null;
  const echec: Veille = { etat: "injoignable", lignes: connu?.lignes ?? [], nouvelles: connu?.nouvelles ?? [] };
  let url = adresseAutorisee(adresse);
  const signal = AbortSignal.timeout(8_000);
  try {
    for (let saut = 0; url && saut < 4; saut++) {
      const r: Response = await appel(url, { cache: "no-store", redirect: "manual", signal, headers: { Accept: "text/html" } });
      if (r.status >= 300 && r.status < 400) {
        url = adresseAutorisee(new URL(r.headers.get("location") ?? "", url).href);
        continue;
      }
      if (!r.ok || !/text\/html/i.test(r.headers.get("content-type") ?? "")) return echec;
      const lignes = lignesUtiles((await r.text()).slice(0, 2_000_000));
      if (lignes.length === 0) return echec;
      if (!connu) return { etat: "premiere", lignes, nouvelles: [] };
      const nouvelles = lignes.filter((l) => !connu.lignes.includes(l));
      return { etat: nouvelles.length ? "change" : "inchange", lignes, nouvelles };
    }
  } catch {
    // Site arrêté ou trop lent : signalé comme injoignable.
  }
  return echec;
}
