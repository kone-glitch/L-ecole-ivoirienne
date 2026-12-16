import { NextResponse } from "next/server";
import { fichierCours } from "@/lib/copie";
import { titreRepli } from "@/lib/cours-du-jour";
import { titreLecon } from "@/lib/lecons";
import { reponsesDe, seanceDe } from "@/lib/cours-eleve";
import { createClient } from "@/lib/supabase/server";

// Fabrique le fichier du cours à la demande, pour l'élève qui a reçu cette séance. Rien n'est gardé ici.
export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, supabase] = await Promise.all([params, createClient()]);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const seance = user ? await seanceDe(user.id, { id }) : null;
  const reponses = seance?.conversation_id ? await reponsesDe(seance.conversation_id) : [];
  if (!seance || !reponses.length) return new NextResponse("Cours introuvable.", { status: 404 });
  const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${seance.jour}T12:00:00Z`));
  const titre = seance.titre ? titreLecon(seance.numero, seance.titre) : titreRepli(seance.matiere, seance.jour);
  return new NextResponse(fichierCours({ titre, matiere: seance.matiere, reponses }, date), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": 'attachment; filename="cours.html"',
      "Cache-Control": "private, no-store",
    },
  });
}
