import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { enDocument, marqueDocument, nomDeFichier } from "@/lib/document-word";

// L'élève enregistre une de ses conversations avec le tuteur sur son appareil (document Word).
// Les droits de la base (RLS) garantissent qu'il ne peut lire que ses propres conversations.
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("c") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Conversation introuvable.", { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/connexion", request.url));

  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, title, created_at")
    .eq("id", id)
    .eq("student_id", user.id)
    .maybeSingle();
  if (!conversation) return new NextResponse("Conversation introuvable.", { status: 404 });

  // Même règle que pour une seule réponse ou un cours : réglage « Téléchargement » de l'offre.
  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const { data: limites } = await supabase
    .from("tier_limits")
    .select("can_download")
    .eq("tier", offre ?? "gratuit")
    .single();
  if (!limites?.can_download) {
    return new NextResponse("Le téléchargement est réservé aux offres Standard et Premium.", { status: 403 });
  }

  const { data: messages } = await supabase
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: true })
    .limit(500);
  if (!messages || messages.length === 0) return new NextResponse("Cette conversation est vide.", { status: 404 });

  const titre = conversation.title?.trim() || "Conversation avec le tuteur";
  const debut = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" }).format(
    new Date(conversation.created_at),
  );
  const texte = [
    `Conversation commencée le ${debut}.`,
    ...messages.map((m) =>
      `## ${m.role === "user" ? "Ta question" : "Réponse du tuteur"}\n\n${String(m.content)
        .replace(/\[\/?SCHEMA\]/g, "")
        .trim()}`,
    ),
  ].join("\n\n");

  const marque = await marqueDocument(supabase, user.id);
  return new NextResponse("﻿" + enDocument(titre, texte, marque), {
    headers: {
      "Content-Type": "application/msword; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nomDeFichier(titre, "conversation")}.doc"`,
      "Cache-Control": "private, no-store",
    },
  });
}
