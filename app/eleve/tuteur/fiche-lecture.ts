import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { agirParcours } from "../cours/parcours-actions";
import { estPhysiqueChimieTerminaleD, nomMatierePC, positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import { nomLeconClassee } from "@/lib/lecons";
import { ficheTuteurLisible, ID_FICHE_TUTEUR } from "@/lib/fiche-tuteur-lecture";

/** Toujours utiliser le client de l'élève, jamais une clé qui contourne les droits. */
type ClientEleve = Awaited<ReturnType<typeof createClient>>;
const COURS_PUBLIE = "id,title,body,publier_le,subject_id,lecon_no,subjects(name,slug)";

function matiereDe(subjects: unknown) {
  const sujet = [subjects].flat()[0] as { name?: string; slug?: string } | null;
  return { matiere: sujet?.name ?? "Cours", maths: sujet?.slug === "maths" };
}

export async function lireFicheTuteur(supabase: ClientEleve, classe: number, id: string) {
  if (!ID_FICHE_TUTEUR.test(id)) return null;
  const maintenant = Date.now();
  const lecture = await supabase.from("resources").select(COURS_PUBLIE)
    .eq("id", id).eq("level_id", classe).eq("type", "cours").eq("published", true).maybeSingle();
  if (lecture.error) return null;
  const fiche = lecture.data;
  const visible = fiche
    ? ficheTuteurLisible(fiche, maintenant)
      ? { titre: fiche.title, texte: fiche.body!, ...matiereDe(fiche.subjects) }
      : null
    : await (async () => {
      const { data, error } = await supabase.rpc("bibliotheque_decouverte", { p_ressource: id })
        .maybeSingle<{ titre: string; matiere: string; body: string | null }>();
      return !error && data?.body?.trim()
        ? { titre: data.titre, matiere: data.matiere, texte: data.body, maths: /^math[ée]matiques$/i.test(data.matiere.trim()) } : null;
    })();
  if (!visible) return null;
  if (fiche?.subject_id && fiche.lecon_no && estPhysiqueChimieTerminaleD(classe, fiche.subject_id)) {
    const ordre = (await lireOrdreLecons(classe, fiche.subject_id)).positions[fiche.subject_id] ?? {};
    const positions = positionsAfficheesPC(classe, fiche.subject_id, ordre, fiche.lecon_no);
    visible.titre = nomLeconClassee(positions, fiche.lecon_no, visible.titre) ?? visible.titre;
    visible.matiere = nomMatierePC(visible.matiere, classe, fiche.subject_id, ordre, fiche.lecon_no);
  }

  // Réutilise l'autorisation et les verrous serveur du parcours élève.
  // Ne renvoie jamais les trois séances en bloc au tuteur.
  const parcours = await agirParcours(id, "lire");
  if (parcours.statut === "ok") return {
    mode: "seances" as const, titre: visible.titre, matiere: visible.matiere, parcours,
  };
  return parcours.statut === "non_configure" ? { mode: "fiche" as const, ...visible } : null;
}

export async function raccourciCoursDuJour(supabase: ClientEleve, classe: number, userId: string, maintenant = new Date()) {
  // Seulement les cours qui ont une séance aujourd'hui et une publication prévue pour cette séance.
  // Cette lecture ne commence ni ne termine une séance et ne déclenche pas la publication.
  const jour = maintenant.toISOString().slice(0, 10);
  // Ces deux tables de planning sont privées : on ne lit que les métadonnées
  // de la session et de sa classe, jamais le texte avec ce client.
  const admin = createAdminClient();
  const [seances, calendrier] = await Promise.all([
    admin.from("seances_cours").select("subject_id,heure,etat").eq("student_id", userId).eq("jour", jour).order("heure"),
    admin.from("lecons_calendrier").select("subject_id,lecon_no,le").eq("level_id", classe)
      .gte("le", `${jour}T00:00:00Z`).lte("le", maintenant.toISOString()).order("le", { ascending: false }),
  ]);
  if (seances.error || calendrier.error) return null;
  const prevue = (calendrier.data ?? []).find((d) => (seances.data ?? []).some((s) =>
    s.subject_id === d.subject_id && s.etat !== "faite" &&
    Date.parse(`${jour}T${s.heure}Z`) === Date.parse(d.le)));
  if (!prevue) return null;
  const ressources = await supabase.from("resources").select("id,title,publier_le,access_tier")
    .eq("level_id", classe).eq("subject_id", prevue.subject_id).eq("lecon_no", prevue.lecon_no)
    .eq("type", "cours").eq("published", true).eq("has_body", true).order("access_tier", { ascending: false }).order("id").limit(10);
  if (ressources.error) return null;
  const fiche = (ressources.data ?? []).find((r) =>
    r.publier_le == null || Date.parse(r.publier_le) <= maintenant.getTime());
  return fiche ? { id: fiche.id, titre: fiche.title } : null;
}
