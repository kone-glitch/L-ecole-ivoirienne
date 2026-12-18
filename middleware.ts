import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { regleContenu } from "@/lib/csp";
import { enregistrerVisite } from "@/lib/visites";
import { estEspaceEleve, lienDateNaissance, naissanceManquante, PAGE_NAISSANCE } from "@/lib/naissance-eleve";

// Interruptions temporaires : retirer ce bloc par un revert pour rouvrir le site.
const PAGE_MAINTENANCE = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>L’École Ivoirienne | Maintenance</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:1.5rem;background:#f4f7f2;color:#17352c;font:1rem/1.5 system-ui,sans-serif}main{max-width:36rem;width:100%;padding:clamp(1.5rem,6vw,3rem);border:1px solid #c9d9cf;border-top:5px solid #087452;border-radius:1.25rem;background:white}img{width:3rem;height:auto;vertical-align:middle;margin-right:.6rem}h1{line-height:1.15;margin:1.25rem 0 .65rem}p{margin:.65rem 0 0}</style>
</head><body><main><strong><img src="/logo-ecole.png" alt="">L’École Ivoirienne</strong><h1>Site en maintenance</h1><p>Le site est temporairement indisponible. Réessayez plus tard.</p><p>Merci pour votre patience.</p></main></body></html>`;

function reponseMaintenance(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const lecture = request.method === "GET" || request.method === "HEAD";
  // Les routes administratives utilisent toujours la session, le rôle et la 2FA existants.
  if (
    path === "/admin" || path.startsWith("/admin/") ||
    (path === "/connexion" && request.nextUrl.searchParams.get("admin") === "1") ||
    path === "/connexion/code"
  ) return null;
  if (lecture && (path === "/logo-ecole.png" || path === "/logo.png" || /^\/avatars\/[a-z0-9/-]+\.svg$/.test(path))) {
    return NextResponse.next();
  }
  if (lecture && path !== "/" && !path.startsWith("/api/")) {
    const retour = NextResponse.redirect(new URL("/", request.url), 307);
    retour.headers.set("Cache-Control", "no-store");
    return retour;
  }
  const page = lecture && path === "/";
  const headers = {
    "Cache-Control": "no-store",
    "Retry-After": "3600",
    "Content-Type": page ? "text/html; charset=utf-8" : "text/plain; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    "X-Content-Type-Options": "nosniff",
  };
  return new NextResponse(
    request.method === "HEAD" ? null : page ? PAGE_MAINTENANCE : "Le site est temporairement indisponible. Réessayez plus tard.",
    { status: 503, headers },
  );
}

export async function middleware(request: NextRequest, event: NextFetchEvent) {
  // Webhooks publics, authentifiés par leurs secrets dédiés.
  if (
    request.nextUrl.pathname === "/api/webhooks/jeko" ||
    request.nextUrl.pathname === "/api/webhooks/saspay"
  ) {
    return NextResponse.next();
  }

  const maintenance = reponseMaintenance(request);
  if (maintenance) return maintenance;

  // Code unique par page : Next.js le pose sur ses propres scripts, le navigateur refuse tous les autres.
  const csp = regleContenu(btoa(crypto.randomUUID()), process.env.NODE_ENV !== "production");
  const suivante = () => {
    const entetes = new Headers(request.headers);
    entetes.set("Content-Security-Policy", csp);
    const reponse = NextResponse.next({ request: { headers: entetes } });
    reponse.headers.set("Content-Security-Policy", csp);
    return reponse;
  };
  let response = suivante();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          list: { name: string; value: string; options: CookieOptions }[],
          headers: Record<string, string>,
        ) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = suivante();
          list.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, {
              ...options,
              httpOnly: true,
              secure: process.env.NODE_ENV === "production",
              sameSite: "lax",
            })
          );
          Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Compte obligatoire pour entrer dans un espace. Le rôle et les autorisations sont vérifiés ensuite par chaque page.
  const path = request.nextUrl.pathname;
  const zoneProtegee = path.startsWith("/parent") || path.startsWith("/eleve") || path.startsWith("/candidat") || path.startsWith("/admin");
  if (!user && zoneProtegee) {
    return NextResponse.redirect(new URL("/connexion?admin=1", request.url));
  }

  // Couvre aussi la PWA lorsque la session existe déjà, sans intercepter les webhooks, les fichiers ou les parents.
  if (user && request.method === "GET" && estEspaceEleve(path) && path !== PAGE_NAISSANCE &&
      path !== PAGE_NAISSANCE + "/" && !/\.[a-z0-9]{1,8}$/i.test(path)) {
    const { data: profil } = await supabase.from("profiles").select("role,birth_date").eq("id", user.id).maybeSingle();
    if (naissanceManquante(profil)) {
      const saisie = NextResponse.redirect(new URL(lienDateNaissance(path + request.nextUrl.search), request.url));
      for (const cookie of response.cookies.getAll()) saisie.cookies.set(cookie);
      saisie.headers.set("Cache-Control", "private, no-store");
      return saisie;
    }
  }

  // Lien d'invitation : le code est retenu 30 jours pour l'inscription
  const codeInvitation = (request.nextUrl.searchParams.get("ref") ?? "").trim().toUpperCase();
  if (!user && /^[A-Z0-9]{4,12}$/.test(codeInvitation)) {
    response.cookies.set("ei_parrain", codeInvitation, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 30 * 24 * 3600,
      path: "/",
    });
  }

  // Compteur de visiteurs (anonyme, sans cookie)
  enregistrerVisite(request, event);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
