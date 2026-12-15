import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

function redirectionPrivee(destination: URL) {
  const response = NextResponse.redirect(destination);
  response.headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0");
  response.headers.set("Expires", "0");
  response.headers.set("Pragma", "no-cache");
  return response;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const next = request.nextUrl.searchParams.get("next") ?? "";
  // Une adresse de retour illisible est ignorée au lieu de provoquer une erreur.
  const target = next && URL.canParse(next, request.url) ? new URL(next, request.url) : null;
  const cheminChangementEmail = target?.pathname === "/parent/parametres"
    ? "/parent/parametres"
    : target?.pathname === "/eleve/parametres"
      ? "/eleve/parametres"
      : null;
  const allowedTarget = Boolean(
    target
      && target.origin === request.nextUrl.origin
      && ["/reinitialiser-mot-de-passe", "/eleve/parametres", "/parent/parametres", "/parent", "/parent/offres"].includes(target.pathname),
  );
  const destination = allowedTarget && target
    ? target
    : new URL("/reinitialiser-mot-de-passe", request.url);

  const supabase = await createClient();
  let error: { message: string } | null = null;
  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (tokenHash && (type === "recovery" || type === "email_change")) {
    ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type }));
  } else {
    error = { message: "Missing confirmation token." };
  }

  if (error) {
    const failurePath = cheminChangementEmail
      ? `${cheminChangementEmail}?erreur=email`
      : target?.pathname === "/parent" || target?.pathname === "/parent/offres"
        ? `/inscription?erreur=${encodeURIComponent("Le lien de confirmation a expiré. Demande un nouveau lien.")}${target.searchParams.get("plan") ? `&plan=${encodeURIComponent(target.searchParams.get("plan")!)}` : ""}`
      : "/mot-de-passe-oublie?erreur=lien";
    return redirectionPrivee(new URL(failurePath, request.url));
  }

  return redirectionPrivee(destination);
}
