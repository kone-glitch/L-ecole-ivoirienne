import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { matieresSuivies } from "@/lib/emploi-eleve";
import { formulerPlanningScolaire, type CreneauPlanning, type DemandePlanning } from "@/lib/ia/planning-scolaire";

const nom = (relation: unknown) => ([relation].flat()[0] as { name?: string } | null | undefined)?.name?.trim().slice(0, 55) ?? "";

/** Réponse locale sur le compte et la classe vérifiés, sans lire un cours verrouillé ni écrire un planning. */
export async function lirePlanningTuteur(eleveId: string, classeId: number, demande: DemandePlanning) {
  const admin = createAdminClient();
  const maintenant = new Date();
  const [suivies, classe] = await Promise.all([
    matieresSuivies(eleveId),
    admin.from("level_subjects").select("subject_id,subjects(name)").eq("level_id",classeId).order("subject_id").limit(40),
  ]);
  const matieresClasse = (classe.data ?? []).map((l) => nom(l.subjects)).filter(Boolean).sort((a,b)=>a.localeCompare(b,"fr"));
  const ids = new Set(suivies?.map((m) => m.subject_id) ?? []);
  let creneaux: CreneauPlanning[] = [];
  let lectureOk = Boolean(suivies) && !classe.error;
  if (ids.size && demande !== "proposer") {
    const [perso, officiel, debut] = await Promise.all([
      admin.from("emploi_creneaux").select("jour,heure,subject_id,subjects(name)").eq("student_id",eleveId).order("jour").order("heure"),
      admin.from("emploi_classes").select("jour,heure,subject_id,subjects(name)").eq("level_id",classeId).order("jour").order("heure"),
      admin.from("emploi_debuts").select("debut").eq("level_id",classeId).maybeSingle(),
    ]);
    lectureOk = lectureOk && !perso.error && !officiel.error && !debut.error;
    const personnels = (perso.data ?? []).filter((x) => ids.has(x.subject_id));
    const officiels = !debut.data?.debut || debut.data.debut <= maintenant.toISOString().slice(0,10) ? (officiel.data ?? []) : [];
    const lignes = personnels.length ? personnels : officiels.filter((x) => ids.has(x.subject_id));
    creneaux = lignes.map((x) => ({ jour:x.jour,heure:x.heure,matiere:nom(x.subjects) }));
  }
  // S'il n'y a pas de créneau affichable aujourd'hui, vérifier les ouvertures
  // programmées du contenu Gratuit de la classe, sans lire le titre ni le cours.
  let annonces: CreneauPlanning[] = [];
  if (demande === "jour" && !creneaux.some((x) => x.jour === maintenant.getUTCDay())) {
    const jour = maintenant.toISOString().slice(0,10);
    const fin = new Date(Date.parse(jour) + 86_400_000).toISOString();
    const { data, error } = await admin.from("resources")
      .select("publier_le,subjects(name)").eq("level_id",classeId).eq("type","cours").eq("access_tier","gratuit")
      .eq("published",false).not("body","is",null).neq("body","")
      .gte("publier_le",jour + "T00:00:00Z").lt("publier_le",fin).order("publier_le").limit(30);
    lectureOk = lectureOk && !error;
    const vus = new Set<string>();
    for (const r of data ?? []) {
      const matiere = nom(r.subjects);
      const heure = new Date(r.publier_le).toISOString().slice(11,16);
      const cle = heure + matiere;
      if (!matiere || vus.has(cle) || annonces.length >= 4) continue;
      vus.add(cle);
      annonces.push({jour:maintenant.getUTCDay(),heure,matiere});
    }
  }
  const propres = (classe.data ?? []).filter((l)=>ids.has(l.subject_id)).map((l)=>nom(l.subjects)).filter(Boolean);
  return formulerPlanningScolaire(demande,{creneaux,matieres:propres.length ? propres : matieresClasse,maintenant,lectureOk,annonces});
}
