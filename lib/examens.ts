// Affichage du temps des examens blancs.

/** Temps restant : « 1:05:09 » ou « 4:07 ». */
export function chrono(secondes: number): string {
  const s = Math.max(0, Math.ceil(secondes));
  const deux = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${deux(m)}:${deux(s % 60)}` : `${m}:${deux(s % 60)}`;
}

/** Durée d'une épreuve : « 45 min », « 2 h », « 1 h 30 ». */
export function dureeLisible(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

export function limitePaiementExamen(ouvre: string, ferme: string, limite: string | null): number {
  return Math.min(Date.parse(ferme), limite ? Date.parse(limite) : Date.parse(ouvre) + 10 * 60_000);
}

export type EtatExamen = "avenir" | "ouvert" | "ferme";

/** Où en est un examen lancé. Sans dates, il est fermé. */
export function etatExamen(ouvre: string | null, ferme: string | null, maintenant = Date.now()): EtatExamen {
  if (!ouvre || !ferme || maintenant >= Date.parse(ferme)) return "ferme";
  return maintenant < Date.parse(ouvre) ? "avenir" : "ouvert";
}

/** « jeudi 17 décembre à 09:00 », heure de Côte d'Ivoire. */
export function dateLisible(date: string): string {
  const d = new Date(date);
  const zone = { timeZone: "Africa/Abidjan" } as const;
  const jour = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...zone });
  return `${jour} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", ...zone })}`;
}

/** Découpe les adresses pour que chaque email reste ouvrable par la messagerie. */
export function lotsAdresses(adresses: string[], max = 1200): string[][] {
  const lots: string[][] = [];
  let taille = max + 1;
  for (const a of adresses) {
    if (taille + a.length + 3 > max) {
      lots.push([]);
      taille = 0;
    }
    lots[lots.length - 1].push(a);
    taille += a.length + 3;
  }
  return lots;
}
