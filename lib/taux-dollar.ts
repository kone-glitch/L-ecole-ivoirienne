import "server-only";

import { lireTaux, type Taux } from "@/lib/dollars";

/** Gratuit, sans clé, gardé 6 heures. Aucune donnée du site n'est envoyée. */
export async function tauxDuJour(): Promise<Taux | null> {
  try {
    const r = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", {
      next: { revalidate: 21600 },
      signal: AbortSignal.timeout(4000),
    });
    return r.ok ? lireTaux(await r.text()) : null;
  } catch {
    return null;
  }
}
