import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { texteLecon } from "@/lib/emploi-classe";
import {
  choisirLecon, infoEmploi, leconConnue, lireTitre, partiesDonnees, titreRepli, titresFaits,
  type Lecon, type SeancePassee,
} from "@/lib/cours-du-jour";
import { MESSAGES_TUTEUR } from "@/lib/ia/tuteur-classe";

// Ces tables ne sont lisibles qu'ici : chaque lecture est limitée à l'élève de la session, donné par l'appelant.
export type Seance = {
  id: string;
  jour: string;
  heure: string;
  subject_id: number;
  matiere: string;
  titre: string | null;
  numero: number | null;
  /** Numéro de la leçon écrite donnée à cette séance. null : cours préparé par l'IA. */
  lecon_no: number | null;
  etat: "a_faire" | "commencee" | "faite";
  conversation_id: string | null;
};

const UUID = /^[0-9a-f-]{36}$/i;
const COLONNES = "id, jour, heure, subject_id, titre, numero, lecon_no, etat, conversation_id, subjects(name)";
// Au-delà, la préparation a été interrompue (l'IA répond en 90 secondes au plus) : l'élève peut relancer son cours.
const PREPARATION_MAX = 3 * 60_000;

const nom = (lien: unknown) => ([lien].flat()[0] as { name?: string } | undefined)?.name ?? "ta matière";

/** Séance de cet élève, par son identifiant ou par sa conversation. null si elle n'existe pas ou n'est pas à lui. */
export async function seanceDe(eleveId: string, par: { id: string } | { conversation: string }): Promise<Seance | null> {
  const [colonne, valeur] = "id" in par ? ["id", par.id] : ["conversation_id", par.conversation];
  if (!UUID.test(valeur)) return null;
  const { data } = await createAdminClient().from("seances_cours").select(COLONNES).eq(colonne, valeur).eq("student_id", eleveId).maybeSingle();
  if (!data) return null;
  const { subjects, ...seance } = data;
  return { ...seance, matiere: nom(subjects) } as Seance;
}

/** L'élève a-t-il encore droit aux cours de cette matière ? */
export async function coursPermis(eleveId: string, matiereId: number): Promise<boolean> {
  const { data } = await createAdminClient().rpc("cours_matieres", { p_student: eleveId });
  return ((data ?? []) as { subject_id: number }[]).some((m) => m.subject_id === matiereId);
}

/** Réponses du tuteur dans la conversation d'une séance, sans les refus ni la liste des sources. */
export async function reponsesDe(conversationId: string): Promise<string[]> {
  const { data } = await createAdminClient()
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(500);
  const refus = new Set(Object.values(MESSAGES_TUTEUR));
  return (data ?? [])
    .filter((m) => m.role === "assistant" && !refus.has(m.content))
    .map((m) => String(m.content).replace(/\n\nSources :[\s\S]*$/, ""));
}

export type Ouverture =
  | { statut: "refus"; erreur: "tot" | "passee" | "abonnement" | "indisponible" }
  /** Cours déjà donné, ou en préparation par un premier clic. */
  | { statut: "ouverte"; conversationId: string }
  /** Séance réservée : cet appel, et lui seul, doit demander le cours à l'IA. */
  | { statut: "reservee"; conversationId: string; seance: Seance };

export async function ouvrirCours(eleveId: string, seanceId: string): Promise<Ouverture> {
  const admin = createAdminClient();
  const indisponible = { statut: "refus", erreur: "indisponible" } as const;
  if (!UUID.test(seanceId)) return indisponible;
  const { data: statut } = await admin.rpc("seance_commencer", { p_student: eleveId, p_seance: seanceId });
  if (statut === "tot" || statut === "passee" || statut === "abonnement") return { statut: "refus", erreur: statut };
  const seance = statut === "ok" ? await seanceDe(eleveId, { id: seanceId }) : null;
  if (!seance) return indisponible;

  if (seance.conversation_id) {
    const ancienne = seance.conversation_id;
    const { data: conversation } = await admin.from("conversations").select("id, created_at").eq("id", ancienne).eq("student_id", eleveId).maybeSingle();
    if (conversation) {
      const reponses = await reponsesDe(ancienne);
      if (reponses.length) {
        if (!seance.titre) await noterCours(seance, ancienne, null, reponses[0]);
        return { statut: "ouverte", conversationId: ancienne };
      }
      if (Date.now() - Date.parse(conversation.created_at) < PREPARATION_MAX) return { statut: "ouverte", conversationId: ancienne };
    }
    await libererCours(seance, ancienne);
    // Rendre la séance la remet « à faire » : sans ce rappel, un cours repris serait compté manqué.
    const { data: repris } = await admin.rpc("seance_commencer", { p_student: eleveId, p_seance: seanceId });
    if (repris !== "ok") return indisponible;
  }

  const { data: nouvelle } = await admin.from("conversations").insert({ student_id: eleveId, title: `Cours : ${seance.matiere}`.slice(0, 60) }).select("id").single();
  if (!nouvelle) return indisponible;
  // Deux clics en même temps : la base n'en laisse écrire qu'un, et la relecture dit lequel.
  await admin.from("seances_cours").update({ conversation_id: nouvelle.id }).eq("id", seance.id).is("conversation_id", null);
  const relue = await seanceDe(eleveId, { id: seance.id });
  if (relue && relue.conversation_id === nouvelle.id) return { statut: "reservee", conversationId: nouvelle.id, seance: relue };
  await admin.from("conversations").delete().eq("id", nouvelle.id);
  return relue?.conversation_id ? { statut: "ouverte", conversationId: relue.conversation_id } : indisponible;
}

/** Le cours n'a pas pu être donné : la séance redevient disponible, sans conversation vide. */
export async function libererCours(seance: Seance, conversationId: string) {
  const admin = createAdminClient();
  await admin
    .from("seances_cours")
    .update({ conversation_id: null, ...(seance.titre ? {} : { etat: "a_faire", commence_le: null }) })
    .eq("id", seance.id)
    .eq("conversation_id", conversationId);
  await admin.from("conversations").delete().eq("id", conversationId);
}

/**
 * Leçon écrite prévue pour cette séance, lue avec les droits de l'élève : la base applique sa classe et son offre.
 * null : aucune leçon écrite ne lui est ouverte, l'IA prépare alors le cours.
 */
export async function leconEcrite(eleve: Awaited<ReturnType<typeof createClient>>, eleveId: string, niveauId: number, seance: Seance) {
  const { data: numero, error } = await createAdminClient().rpc("seance_lecon", { p_student: eleveId, p_seance: seance.id });
  if (error) console.error("[cours] Leçon prévue illisible:", error.code);
  if (!numero) return null;
  const { data: textes } = await eleve.from("resources").select("title, body, type, access_tier")
    .eq("level_id", niveauId).eq("subject_id", seance.subject_id).eq("lecon_no", numero).eq("published", true);
  const texte = texteLecon(Number(numero), textes ?? []);
  return texte && { numero: Number(numero), ...texte };
}

/** Leçon de cette séance, et leçons déjà finies dans la matière. */
export async function leconDe(eleveId: string, niveauId: number, seance: Seance): Promise<{ lecon: Lecon; faits: string[] }> {
  const admin = createAdminClient();
  const [{ data: passees }, { data: programme }] = await Promise.all([
    admin
      .from("seances_cours")
      .select("id, titre, etat, jour, heure")
      .eq("student_id", eleveId)
      .eq("subject_id", seance.subject_id)
      .not("titre", "is", null)
      .order("jour", { ascending: false })
      .order("heure", { ascending: false })
      .limit(300),
    admin
      .from("chapters")
      .select("title")
      .eq("level_id", niveauId)
      .eq("subject_id", seance.subject_id)
      .not("validated_at", "is", null)
      .order("position")
      .limit(300),
  ]);
  const autres = ((passees ?? []) as (SeancePassee & { id: string })[]).filter((s) => s.id !== seance.id);
  // Conversation effacée par l'élève : son cours du jour garde la même leçon.
  const connue = leconConnue(seance.titre);
  const lecon = connue
    ? { titre: connue, source: "reprise" as const }
    : choisirLecon(autres, (programme ?? []).map((c) => String(c.title)));
  return { lecon, faits: titresFaits(autres) };
}

/** Garde le titre de la leçon donnée. Sans effet si la séance a été reprise entre-temps par une autre conversation. */
export async function noterCours(seance: Seance, conversationId: string, lecon: Lecon | null, reponse: string, numero: number | null = null) {
  const admin = createAdminClient();
  const titre = (lecon?.titre ?? lireTitre(reponse) ?? titreRepli(seance.matiere, seance.jour)).slice(0, 160);
  const { error } = await admin.from("seances_cours").update({ titre, ...(numero ? { lecon_no: numero } : {}) }).eq("id", seance.id).eq("conversation_id", conversationId);
  if (error) console.error("[cours] Titre non enregistré:", error.code);
  await admin.from("conversations").update({ title: (leconConnue(titre) ? `Cours : ${titre}` : titre).slice(0, 80) }).eq("id", conversationId);
}

export const partiesDe = async (conversationId: string) => partiesDonnees(await reponsesDe(conversationId));

/** Mémoire de l'emploi du temps. Texte vide si l'élève n'en a pas, n'y a plus droit, ou si la lecture échoue. */
export async function emploiPourTuteur(eleveId: string, pendantCours: boolean): Promise<string> {
  try {
    const admin = createAdminClient();
    const maintenant = new Date();
    const { data: creneaux } = await admin.from("emploi_creneaux").select("jour, heure, subject_id, subjects(name)").eq("student_id", eleveId);
    if (!creneaux?.length) return "";
    const { data: suivies } = await admin.rpc("cours_matieres", { p_student: eleveId });
    const permises = new Set(((suivies ?? []) as { subject_id: number }[]).map((m) => m.subject_id));
    const actifs = creneaux.filter((c) => permises.has(c.subject_id));
    if (!actifs.length) return "";
    // Crée les cours du jour si l'élève n'a pas encore ouvert son emploi du temps.
    await admin.rpc("seances_du_jour", { p_student: eleveId });
    const { data: seances } = await admin
      .from("seances_cours")
      .select("heure, etat, titre, subject_id, subjects(name)")
      .eq("student_id", eleveId)
      .eq("jour", maintenant.toISOString().slice(0, 10));
    return infoEmploi({
      creneaux: actifs.map((c) => ({ jour: c.jour, heure: c.heure, matiere: nom(c.subjects) })),
      seances: (seances ?? []).filter((s) => permises.has(s.subject_id)).map((s) => ({ heure: s.heure, etat: s.etat, titre: leconConnue(s.titre), matiere: nom(s.subjects) })),
      maintenant,
      rappeler: !pendantCours,
    });
  } catch {
    return "";
  }
}
