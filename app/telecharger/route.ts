import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminUserHasPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { enDocument, marqueDocument, nomDeFichier } from "@/lib/document-word";
import { titreLecon } from "@/lib/lecons";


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
    .select("role, level_id")
    .eq("id", user.id)
    .single();

  // La base ne renvoie que les contenus publiés et autorisés par la classe et l'offre
  const lecture = supabase.from("resources").select("title, body, file_path, lecon_no").eq("id", id);
  const { data: contenu } = await (moi?.role === "student" ? lecture.eq("level_id", moi.level_id ?? 0) : lecture).maybeSingle();
  if (!contenu) {
    return new NextResponse("Contenu introuvable, ou non prévu pour votre classe ou votre offre.", { status: 404 });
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

  const titre = titreLecon(contenu.lecon_no, contenu.title);
  const nomFichier = nomDeFichier(titre, "cours");

  const marque = await marqueDocument(supabase, user.id);

  const document = enDocument(titre, contenu.body, marque);
  if (format === "html") return new NextResponse(document, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
  });
  return new NextResponse("\ufeff" + document, {
    headers: {
      "Content-Type": "application/msword; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nomFichier}.doc"`,
    },
  });
}
