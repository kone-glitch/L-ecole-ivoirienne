import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { CorpsTropVolumineux, lireCorpsLimite } from "@/lib/request-body";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PAR_EXPEDITEUR = 3; // par heure
const MAX_GLOBAL = 60; // par heure, tous visiteurs confondus

// Empreinte non réversible de l'expéditeur : sert seulement à limiter les envois répétés.
function empreinteExpediteur(request: Request) {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "inconnu";
  const sel = process.env.VISITS_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return createHash("sha256").update(`avis|${sel}|${ip}`).digest("hex").slice(0, 32);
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

  const admin = createAdminClient();
  const expediteur = empreinteExpediteur(request);
  const ilYaUneHeure = new Date(Date.now() - 3_600_000).toISOString();
  const [{ count: recentsExpediteur, error: e1 }, { count: recentsTotal, error: e2 }] = await Promise.all([
    admin.from("site_reviews").select("id", { count: "exact", head: true }).eq("sender_hash", expediteur).gte("created_at", ilYaUneHeure),
    admin.from("site_reviews").select("id", { count: "exact", head: true }).gte("created_at", ilYaUneHeure),
  ]);
  if (e1 || e2) {
    console.error("[avis] Contrôle du volume indisponible:", e1?.code ?? e2?.code);
    return NextResponse.json(
      { error: "L’envoi des avis est momentanément indisponible. Réessaie plus tard." },
      { status: 503 },
    );
  }
  if ((recentsExpediteur ?? 0) >= MAX_PAR_EXPEDITEUR || (recentsTotal ?? 0) >= MAX_GLOBAL) {
    return NextResponse.json(
      { error: "Merci, nous avons bien reçu tes avis. Réessaie un peu plus tard pour en envoyer un autre." },
      { status: 429 },
    );
  }

  const { error } = await admin.from("site_reviews").insert({
    rating,
    message,
    display_name: displayName || null,
    email: email || null,
    status: "new",
    sender_hash: expediteur,
  });

  if (error) {
    console.error("[avis] Échec de l’enregistrement:", error.code);
    return NextResponse.json(
      { error: "L’envoi des avis est momentanément indisponible. Réessaie plus tard." },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true });
}
