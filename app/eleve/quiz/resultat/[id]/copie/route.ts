import { NextResponse } from "next/server";
import { fichierCopie } from "@/lib/copie";
import { copieDe } from "@/lib/copie-eleve";
import { createClient } from "@/lib/supabase/server";

// Fabrique le fichier à la demande. Il part sur l'appareil de l'élève et n'est gardé nulle part ici.
export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, supabase] = await Promise.all([params, createClient()]);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const copie = user ? await copieDe(supabase, user.id, id) : null;
  if (!copie) return new NextResponse("Copie introuvable.", { status: 404 });
  const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" }).format(new Date(copie.date));
  return new NextResponse(fichierCopie(copie, date), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": 'attachment; filename="sujet.html"',
      "Cache-Control": "private, no-store",
    },
  });
}
