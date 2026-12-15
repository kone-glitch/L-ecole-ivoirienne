import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { enregistrerVisite } from "@/lib/visites";

export async function middleware(request: NextRequest, event: NextFetchEvent) {
  // Webhooks publics, authentifiés par leurs secrets dédiés.
  if (
    request.nextUrl.pathname === "/api/webhooks/jeko" ||
    request.nextUrl.pathname === "/api/webhooks/saspay"
  ) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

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
          response = NextResponse.next({ request });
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

  // Compte obligatoire pour entrer dans l'espace parent ou élève
  const path = request.nextUrl.pathname;
  const zoneProtegee = path.startsWith("/parent") || path.startsWith("/eleve") || path.startsWith("/candidat");
  if (!user && zoneProtegee) {
    return NextResponse.redirect(new URL("/connexion", request.url));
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
