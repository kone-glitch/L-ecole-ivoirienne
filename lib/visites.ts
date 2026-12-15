import type { NextFetchEvent, NextRequest } from "next/server";

// Compteur de visiteurs maison : aucune donnée personnelle conservée.
// L'empreinte du visiteur change chaque jour et ne peut pas être reliée à une personne.

const ROBOTS =
  /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|headless|lighthouse|pingdom|monitor|uptime|curl|wget|python|axios|node-fetch|go-http|vercel/i;

// Pages comptées : tout le site sauf l'administration, les API et les fichiers
function pageComptee(request: NextRequest) {
  if (request.method !== "GET") return false;
  const path = request.nextUrl.pathname;
  if (path.startsWith("/admin") || path.startsWith("/api") || path.startsWith("/_next") || path.includes(".")) return false;
  const h = request.headers;
  // Uniquement les vraies ouvertures de page, pas les préchargements ni les navigations internes
  if (h.get("rsc") || h.get("next-router-prefetch") || h.get("purpose") === "prefetch" || h.get("next-action")) return false;
  const dest = h.get("sec-fetch-dest");
  if (dest ? dest !== "document" : !(h.get("accept") ?? "").includes("text/html")) return false;
  const ua = h.get("user-agent") ?? "";
  return ua.length > 0 && !ROBOTS.test(ua);
}

function provenance(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("ref")) return "Lien de parrainage";
  const utm = (params.get("utm_source") ?? "").trim().toLowerCase();
  if (utm) return utm.slice(0, 60);
  const referer = request.headers.get("referer");
  if (!referer) return "direct";
  try {
    const hote = new URL(referer).hostname.replace(/^www\./, "");
    if (hote === request.nextUrl.hostname) return "direct";
    if (/google\./.test(hote)) return "google";
    if (/facebook\.com|fb\.com|fb\.me/.test(hote)) return "facebook";
    if (/instagram\.com/.test(hote)) return "instagram";
    if (/tiktok\.com/.test(hote)) return "tiktok";
    if (/whatsapp\.com|wa\.me/.test(hote)) return "whatsapp";
    return hote.slice(0, 60);
  } catch {
    return "direct";
  }
}

async function empreinte(texte: string) {
  const octets = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(octets).slice(0, 8), (o) => o.toString(16).padStart(2, "0")).join("");
}

export function enregistrerVisite(request: NextRequest, event: NextFetchEvent) {
  // Jamais en local : les tests ne doivent pas gonfler les chiffres de production
  if (process.env.NODE_ENV !== "production") return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle || !pageComptee(request)) return;

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "";
  const ua = request.headers.get("user-agent") ?? "";
  const jour = new Date().toISOString().slice(0, 10);
  const sel = process.env.VISITS_SALT || cle;

  event.waitUntil(
    (async () => {
      try {
        const visiteur = await empreinte(`${sel}|${jour}|${ip}|${ua}`);
        await fetch(`${url}/rest/v1/site_visits`, {
          method: "POST",
          headers: {
            apikey: cle,
            Authorization: `Bearer ${cle}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal",
          },
          body: JSON.stringify({
            visitor: visiteur,
            path: request.nextUrl.pathname.slice(0, 200),
            source: provenance(request),
            device: /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "ordinateur",
          }),
        });
      } catch {
        // Un échec de comptage ne doit jamais gêner la visite
      }
    })(),
  );
}
