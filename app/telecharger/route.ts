import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminUserHasPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";

function echapper(texte: string) {
  return texte.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function enDocument(titre: string, texte: string) {
  const blocs = texte
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((bloc) => bloc.trim())
    .filter(Boolean)
    .map((b) => {
      if (b.startsWith("## ")) return `<h3>${echapper(b.slice(3))}</h3>`;
      if (b.startsWith("# ")) return `<h2>${echapper(b.slice(2))}</h2>`;
      return `<p>${echapper(b).replace(/\n/g, "<br>")}</p>`;
    });
  return (
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">` +
    `<head><meta charset="utf-8"><title>${echapper(titre)}</title>` +
    `<style>body{font-family:Calibri,Arial,sans-serif;font-size:12pt;line-height:1.5}h1{color:#047857}</style></head>` +
    `<body><h1>${echapper(titre)}</h1>${blocs.join("")}` +
    `<p style="color:#888;font-size:9pt">École Ivoirienne</p></body></html>`
  );
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const format = request.nextUrl.searchParams.get("format") ?? "doc";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/connexion", request.url));

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  // La base ne renvoie que les contenus publiés et autorisés par l'offre
  const { data: contenu } = await supabase
    .from("resources")
    .select("title, body, file_path")
    .eq("id", id)
    .single();
  if (!contenu) {
    return new NextResponse("Contenu introuvable ou non inclus dans votre offre.", { status: 404 });
  }

  const adminPeutTelecharger = moi?.role === "admin"
    && await adminUserHasPermission(user.id, "content:manage");

  if (!adminPeutTelecharger) {
    const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
    const { data: limites } = await supabase
      .from("tier_limits")
      .select("can_download")
      .eq("tier", offre ?? "gratuit")
      .single();
    if (!limites?.can_download) {
      return new NextResponse("Le téléchargement est réservé aux offres Standard et Premium.", { status: 403 });
    }
  }

  if (format === "pdf") {
    if (!contenu.file_path) return new NextResponse("Aucun PDF pour ce contenu.", { status: 404 });
    const { data: lien } = await createAdminClient()
      .storage.from("contenus")
      .createSignedUrl(contenu.file_path, 60, { download: true });
    if (!lien) return new NextResponse("Fichier indisponible.", { status: 500 });
    return NextResponse.redirect(lien.signedUrl);
  }

  if (!contenu.body) return new NextResponse("Aucun texte pour ce contenu.", { status: 404 });

  const nomFichier =
    contenu.title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9 _-]/g, "")
      .trim()
      .replace(/\s+/g, "_") || "cours";

  return new NextResponse("\ufeff" + enDocument(contenu.title, contenu.body), {
    headers: {
      "Content-Type": "application/msword; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nomFichier}.doc"`,
    },
  });
}
