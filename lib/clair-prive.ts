// Clair privé : réservé au propriétaire et aux tuteurs. Seul le serveur de L'École le lit, avec une clé de service.
// Sans réglage, l'ancienne lecture du site public continue, pour que la bascule se fasse sans coupure.

export type CoursClair = {
  id: string;
  classes?: string[];
  concours?: string[];
  matiere: string;
  titre: string;
  type: string;
  offre: "gratuit" | "standard" | "premium";
  mots_cles: string[];
  contenu: string;
  source: string;
};
export type ClairPrive = { cours: CoursClair[]; programmes: unknown[] };

const TAILLE_MAX = 5_000_000;
const DUREE = 60_000;
let memoire: { lu: number; data: ClairPrive } | null = null;

export const clairEstPrive = () => Boolean(process.env.CLAIR_API_URL && process.env.CLAIR_SERVICE_KEY);

const liste = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
function coursValide(v: unknown): v is CoursClair {
  const c = v as CoursClair;
  return Boolean(c) && typeof c === "object" &&
    [c.id, c.matiere, c.titre, c.type, c.contenu, c.source].every((x) => typeof x === "string") &&
    ["gratuit", "standard", "premium"].includes(c.offre) && liste(c.mots_cles) && liste(c.classes) !== liste(c.concours);
}

export async function lireClairPrive(appel: typeof fetch = fetch): Promise<ClairPrive | null> {
  const cle = process.env.CLAIR_SERVICE_KEY ?? "";
  if (cle.length < 32) return null;
  if (appel === fetch && memoire && Date.now() - memoire.lu < DUREE) return memoire.data;
  try {
    const url = new URL(process.env.CLAIR_API_URL ?? "");
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    const r = await appel(url, {
      headers: { Accept: "application/json", Authorization: `Bearer ${cle}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > TAILLE_MAX) return null;
    const texte = await r.text();
    if (texte.length > TAILLE_MAX) return null;
    const lu = JSON.parse(texte);
    if (lu?.schema !== 1 || !Array.isArray(lu.cours) || !lu.cours.every(coursValide) || !Array.isArray(lu.programmes)) return null;
    const data = { cours: lu.cours as CoursClair[], programmes: lu.programmes as unknown[] };
    if (appel === fetch) memoire = { lu: Date.now(), data };
    return data;
  } catch {
    return null;
  }
}
