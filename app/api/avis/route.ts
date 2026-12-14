import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { CorpsTropVolumineux, lireCorpsLimite } from "@/lib/request-body";

export const runtime = "nodejs";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function adresseClient(request: Request) {
  // The hosting proxy must overwrite x-real-ip or append the connecting client
  // address to x-forwarded-for before this value is used for abuse limits.
  const directe = request.headers.get("x-real-ip")?.trim();
  if (directe && isIP(directe)) return directe.toLowerCase();

  const transferee = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((adresse) => adresse.trim())
    .at(-1);
  return transferee && isIP(transferee) ? transferee.toLowerCase() : null;
}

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

  const ip = adresseClient(request);
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!ip || !secret) {
    return NextResponse.json(
      { error: "L’envoi des avis n’est pas disponible pour le moment." },
      { status: 503 },
    );
  }

  const empreinteAdresse = createHmac("sha256", secret).update(ip).digest("hex");
  const admin = createAdminClient();
  const { error } = await admin.rpc("soumettre_avis_site", {
    p_rating: rating,
    p_message: message,
    p_display_name: displayName || null,
    p_email: email || null,
    p_empreinte_adresse: empreinteAdresse,
  });

  if (error) {
    console.error("[avis] Échec de l’enregistrement:", error.code);
    if (error.message === "rate_limited") {
      return NextResponse.json(
        { error: "Tu as déjà envoyé plusieurs avis récemment. Réessaie dans une heure." },
        { status: 429 },
      );
    }
    if (error.message === "review_capacity_reached") {
      return NextResponse.json(
        { error: "La boîte à avis a atteint sa capacité. Réessaie plus tard." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "La réception des avis n’est pas encore configurée. Réessaie plus tard." },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true });
}
