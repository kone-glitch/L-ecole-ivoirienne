import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CorpsTropVolumineux, lireCorpsLimite } from "@/lib/request-body";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  let contenu: unknown;

  try {
    contenu = JSON.parse(await lireCorpsLimite(request, 16_384));
  } catch (error) {
    if (error instanceof CorpsTropVolumineux) {
      return NextResponse.json({ error: "La demande est trop volumineuse." }, { status: 413 });
    }
    return NextResponse.json({ error: "La demande n’est pas valide." }, { status: 400 });
  }

  if (!contenu || typeof contenu !== "object" || Array.isArray(contenu)) {
    return NextResponse.json({ error: "La demande n’est pas valide." }, { status: 400 });
  }

  const donnees = contenu as Record<string, unknown>;

  // Le champ caché écarte les robots simples sans gêner les visiteurs.
  if (typeof donnees.website === "string" && donnees.website.trim()) {
    return NextResponse.json({ ok: true });
  }

  const rating = Number(donnees.rating);
  const message = typeof donnees.message === "string" ? donnees.message.trim() : "";
  const displayName =
    typeof donnees.display_name === "string" ? donnees.display_name.trim() : "";
  const email = typeof donnees.email === "string" ? donnees.email.trim().toLowerCase() : "";

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: "Choisis une note de 1 à 5 étoiles." }, { status: 400 });
  }
  if (message.length < 10 || message.length > 2000) {
    return NextResponse.json({ error: "Le commentaire doit contenir de 10 à 2 000 caractères." }, { status: 400 });
  }
  if (displayName.length > 80) {
    return NextResponse.json({ error: "Le nom ne peut pas dépasser 80 caractères." }, { status: 400 });
  }
  if (email.length > 254 || (email && !EMAIL.test(email))) {
    return NextResponse.json({ error: "L’adresse email n’est pas valide." }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase.from("site_reviews").insert({
    rating,
    message,
    display_name: displayName || null,
    email: email || null,
  });

  if (error) {
    console.error("[avis] Échec de l’enregistrement:", error.code);
    return NextResponse.json(
      { error: "La réception des avis n’est pas encore configurée. Réessaie plus tard." },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true });
}
