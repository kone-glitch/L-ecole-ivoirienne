"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { citeLecon, lireQuiz, melanger, QUESTIONS_MIN } from "@/lib/quiz";
import { matiereDeLaClasse } from "@/lib/matieres-classe";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireNumeroLecon } from "@/lib/lecons";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function retour(message: string, ok = false): never {
  revalidatePath("/admin/quiz");
  revalidatePath("/eleve", "layout");
  redirect(`/admin/quiz?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

// Les erreurs reviennent dans le formulaire : le texte saisi n'est jamais perdu.
export async function enregistrerQuiz(
  _: { erreurs: string[] },
  formData: FormData,
): Promise<{ erreurs: string[] }> {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  const titre = String(formData.get("title") ?? "").trim();
  const niveau = Number(formData.get("level_id"));
  const matiere = Number(formData.get("subject_id"));
  // Examen blanc : durée obligatoire. Quiz : pas de durée.
  const examen = formData.get("genre") === "examen";
  const giga = formData.get("genre") === "giga";
  const duree = examen || giga ? Number(formData.get("duree")) : null;
  // Un examen n'a jamais de leçon : la base l'efface aussi.
  const lecon = duree === null ? String(formData.get("lecon") ?? "").replace(/\s+/g, " ").trim() : "";
  const numero = duree === null ? lireNumeroLecon(formData.get("lecon_no")) : null;
  const texte = String(formData.get("questions") ?? "");
  // Giga examen : un sujet écrit, composé sur feuille. Pas de questions à cocher.
  const sujet = giga ? String(formData.get("sujet") ?? "").replace(/\r\n?/g, "\n").trim() : null;
  const { questions, erreurs } = giga ? { questions: [], erreurs: [] as string[] } : lireQuiz(texte, duree === null ? QUESTIONS_MIN : 1);
  if (sujet !== null && (sujet.length < 20 || sujet.length > 20000))
    erreurs.push("Le sujet doit contenir entre 20 et 20 000 caractères.");
  if (titre.length < 3 || titre.length > 120) erreurs.unshift("Le titre doit contenir entre 3 et 120 caractères.");
  if (lecon.length > 120) erreurs.unshift("La leçon doit contenir 120 caractères au maximum.");
  if (numero === undefined) erreurs.unshift("Le numéro de leçon doit être compris entre 1 et 200.");
  if (duree !== null && citeLecon(titre))
    erreurs.unshift("Le titre d’un examen ne doit pas citer de leçon ni de chapitre : les élèves le voient avant l’épreuve. Exemple : « Examen blanc n° 1 ».");
  if (duree !== null && (!Number.isSafeInteger(duree) || duree < 5 || duree > 720))
    erreurs.unshift("La durée doit être comprise entre 5 et 720 minutes.");
  if (!Number.isSafeInteger(matiere) || matiere < 1) erreurs.unshift("Choisissez une matière.");
  if (!Number.isSafeInteger(niveau) || niveau < 1) erreurs.unshift("Choisissez une classe.");
  if (!erreurs.length && !(await matiereDeLaClasse(niveau, matiere))) erreurs.push("Cette matière n’est pas enseignée dans cette classe. Choisissez une matière de la classe.");
  if (erreurs.length) return { erreurs: erreurs.slice(0, 12) };
  if (UUID.test(id)) {
    const {data:existant,error:erreurLecture}=await createAdminClient().from("quiz").select("chrono_secondes").eq("id",id).maybeSingle();
    if (erreurLecture) return { erreurs:["Le quiz n’a pas pu être vérifié. Réessayez."] };
    if (existant?.chrono_secondes) return { erreurs:["Le quiz est programmé. Utilisez le formulaire de programmation ou créez un nouveau quiz pour modifier ses questions."] };
  }

  const { data, error } = await createAdminClient().rpc("quiz_enregistrer", {
    p_id: UUID.test(id) ? id : null,
    p_title: titre,
    p_level: niveau,
    p_subject: matiere,
    p_questions: questions.map((q) => melanger(q)),
    p_duree: duree,
    p_giga: giga,
    p_sujet: sujet,
    p_offre: formData.get("offre") === "premium" ? "premium" : "standard",
  });
  if (error?.message.includes("Examen lancé")) return { erreurs: ["Cet examen est lancé. Arrêtez-le avant de le modifier."] };
  if (error || !data) return { erreurs: ["Le quiz n’a pas pu être enregistré. Réessayez."] };
  const { data: avecLecon, error: erreurLecon } =
    duree === null
      ? await createAdminClient().from("quiz").update({ lecon: lecon || null, lecon_no: numero }).eq("id", data).select("id").maybeSingle()
      : { data: true, error: null };
  await logAdminAction({
    actorId: acces.userId,
    action: id ? "quiz.updated" : "quiz.created",
    resourceType: "quiz",
    resourceId: data,
    details: { title: titre, questions: questions.length, duree_minutes: duree, giga },
  });
  if (duree) redirect(`/admin/quiz/${data}`);
  if (erreurLecon || !avecLecon) {
    // Le quiz existe déjà : on ouvre sa modification, pour qu'un nouvel essai ne le crée pas en double.
    revalidatePath("/admin/quiz");
    revalidatePath("/eleve", "layout");
    redirect(`/admin/quiz?id=${data}&erreur=${encodeURIComponent("Le quiz est enregistré, mais pas la leçon. Vérifiez le champ « Leçon », puis enregistrez de nouveau.")}`);
  }
  retour(id ? "Modifications enregistrées." : "Enregistré et verrouillé. Déverrouillez-le quand vous voulez.", true);
}

const REFUS: Record<string, string> = {
  introuvable: "Examen introuvable.",
  deja: "Cet examen est déjà lancé.",
  dates: "La fermeture doit être dans le futur et laisser au moins la durée de l’épreuve après l’ouverture.",
  lien: "Collez un lien WhatsApp : https://chat.whatsapp.com/… pour un groupe, ou https://wa.me/225… pour vous écrire directement.",
  court: "Un examen blanc doit contenir au moins 10 questions.",
};

/** Les liens copiés depuis WhatsApp portent souvent une suite « ?mode=… », inutile. */
const lienPropre = (formData: FormData) => String(formData.get("lien") ?? "").trim().split("?")[0].replace(/\/$/, "");

/** Côte d'Ivoire : même heure que UTC toute l'année. */
function dateSaisie(valeur: FormDataEntryValue | null): string | null | undefined {
  const texte = String(valeur ?? "").trim();
  if (!texte) return null;
  const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(texte) ? new Date(`${texte}:00Z`) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined;
}

// Lance l'examen : il apparaît chez les élèves de la classe, et s'ouvre à l'heure choisie.
export async function lancerExamen(_: { erreur: string }, formData: FormData): Promise<{ erreur: string }> {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  const ouvre = dateSaisie(formData.get("ouvre"));
  const ferme = dateSaisie(formData.get("ferme"));
  const communique = String(formData.get("communique") ?? "").replace(/\r\n?/g, "\n").trim();
  if (!UUID.test(id)) return { erreur: REFUS.introuvable };
  if (ouvre === undefined || ferme === undefined) return { erreur: "Une des dates n’est pas valable." };
  if (communique.length > 1500) return { erreur: "Le communiqué est trop long (1 500 caractères maximum)." };
  if (citeLecon(communique)) return { erreur: "Le communiqué ne doit pas citer de leçon ni de chapitre : les élèves ne doivent pas savoir ce qui est au programme." };
  const lien = lienPropre(formData);
  const admin = createAdminClient();
  // Un examen enregistré avant cette règle peut encore citer une leçon dans son titre.
  const { data: examen, error: erreurTitre } = await admin.from("quiz").select("title").eq("id", id).maybeSingle();
  if (erreurTitre) return { erreur: "L’examen n’a pas pu être lancé. Réessayez." };
  if (!examen) return { erreur: REFUS.introuvable };
  if (citeLecon(examen.title)) return { erreur: "Le titre de cet examen cite une leçon ou un chapitre. Changez-le avec « Modifier le sujet », puis déverrouillez l’examen." };
  const { data, error } = await admin.rpc("examen_lancer", {
    p_id: id,
    p_ouvre: ouvre,
    p_ferme: ferme,
    p_communique: communique,
    p_lien: lien,
  });
  if (error || data !== "ok") return { erreur: REFUS[data as string] ?? "L’examen n’a pas pu être lancé. Réessayez." };
  await logAdminAction({ actorId: acces.userId, action: "examen.launched", resourceType: "quiz", resourceId: id, details: { ouvre, ferme } });
  revalidatePath("/eleve", "layout");
  revalidatePath("/admin/quiz", "layout");
  return { erreur: "" };
}

export async function publierQuiz(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  const published = formData.get("publier") === "oui";
  if (!UUID.test(id)) retour("Quiz introuvable.");
  const admin = createAdminClient();
  const { data: quiz } = await admin.from("quiz").select("duree_minutes").eq("id", id).maybeSingle();
  if (!quiz) retour("Quiz introuvable.");
  // Un examen ne se publie pas : il se lance, avec ses dates et son communiqué.
  if (quiz.duree_minutes && published) redirect(`/admin/quiz/${id}`);
  const { data, error } = await admin.from("quiz").update({ published }).eq("id", id).select("id").maybeSingle();
  if (error || !data) retour("Le quiz n’a pas pu être modifié.");
  await logAdminAction({
    actorId: acces.userId,
    action: "quiz.status.updated",
    resourceType: "quiz",
    resourceId: id,
    details: { published },
  });
  retour(
    published
      ? "Déverrouillé : les abonnés de cette classe peuvent le faire, et ils sont avertis dans leurs messages."
      : quiz.duree_minutes
        ? "Examen verrouillé. Les copies déjà commencées vont jusqu’à leur fin."
        : "Verrouillé.",
    true,
  );
}

// Seul un brouillon peut être supprimé. Les notes déjà obtenues sont conservées.
export async function supprimerQuiz(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) retour("Quiz introuvable.");
  const { data, error } = await createAdminClient()
    .from("quiz")
    .delete()
    .eq("id", id)
    .eq("published", false)
    .select("title")
    .maybeSingle();
  if (error || !data) retour("Verrouillez-le avant de le supprimer.");
  await logAdminAction({
    actorId: acces.userId,
    action: "quiz.deleted",
    resourceType: "quiz",
    resourceId: id,
    details: { title: data.title },
  });
  retour("Supprimé.", true);
}

type Retour = { erreur: string; ok: string };

// Le lien peut changer pendant l'examen : le bouton des élèves mène toujours au dernier lien enregistré.
export async function changerLien(_: Retour, formData: FormData): Promise<Retour> {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return { erreur: REFUS.introuvable, ok: "" };
  const { data, error } = await createAdminClient()
    .from("quiz")
    .update({ lien_groupe: lienPropre(formData) })
    .eq("id", id)
    .eq("giga", true)
    .select("id")
    .maybeSingle();
  if (error || !data) return { erreur: REFUS.lien, ok: "" };
  await logAdminAction({ actorId: acces.userId, action: "examen.link.updated", resourceType: "quiz", resourceId: id });
  revalidatePath(`/admin/quiz/${id}`);
  return { erreur: "", ok: "Lien changé. Les élèves vont maintenant vers ce lien." };
}

// Notes des copies reçues sur WhatsApp. Une case vide veut dire : pas de copie.
export async function enregistrerNotes(_: Retour, formData: FormData): Promise<Retour> {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return { erreur: REFUS.introuvable, ok: "" };
  const notes: Record<string, string> = {};
  for (const [cle, valeur] of formData) {
    const eleve = cle.startsWith("note-") ? cle.slice(5) : "";
    if (!UUID.test(eleve)) continue;
    const note = String(valeur).trim().replace(",", ".");
    if (note && (!/^\d{1,2}(\.\d{1,2})?$/.test(note) || Number(note) > 20))
      return { erreur: `« ${String(valeur).trim()} » n’est pas une note entre 0 et 20.`, ok: "" };
    notes[eleve] = note;
  }
  const { data, error } = await createAdminClient().rpc("examen_notes_giga", { p_quiz: id, p_notes: notes });
  if (error || !data) return { erreur: "Les notes n’ont pas pu être enregistrées. Réessayez.", ok: "" };
  const nombre = Object.values(notes).filter(Boolean).length;
  await logAdminAction({ actorId: acces.userId, action: "examen.marks.saved", resourceType: "quiz", resourceId: id, details: { copies: nombre } });
  revalidatePath(`/admin/quiz/${id}`);
  return { erreur: "", ok: `${nombre} note(s) enregistrée(s).` };
}

export async function publierClassement(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) retour(REFUS.introuvable);
  const publier = formData.get("publier") === "oui";
  const { data, error } = await createAdminClient().rpc("examen_classement", { p_quiz: id, p_publier: publier });
  if (error || !data) retour("Les notes s’envoient après la fermeture de l’examen.");
  await logAdminAction({ actorId: acces.userId, action: "examen.ranking.updated", resourceType: "quiz", resourceId: id, details: { publier } });
  revalidatePath("/eleve", "layout");
  revalidatePath(`/admin/quiz/${id}`);
}

// Réglage du quiz ordinaire, distinct du formulaire des examens et de sa publication.
export async function reglerChronoQuiz(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  const ouvre = dateSaisie(formData.get("ouvre")), ferme = dateSaisie(formData.get("ferme"));
  const minutes = Number(formData.get("duree"));
  const gratuit = formData.get("gratuit") === "oui";
  if (!UUID.test(id) || !Number.isInteger(minutes) || minutes < 1 || minutes > 120 || !ouvre || !ferme
    || ouvre.slice(0,16) !== formData.get("ouvre") || ferme.slice(0,16) !== formData.get("ferme"))
    retour("Renseignez une durée de 1 à 120 minutes et les horaires d’ouverture et de fermeture.");
  const { data, error } = await createAdminClient().rpc("quiz_chrono_regler", {
    p_quiz:id, p_secondes:minutes*60, p_ouvre:ouvre, p_ferme:ferme, p_gratuit:gratuit,
  });
  const refus: Record<string,string> = {
    introuvable:"Ce réglage est réservé aux quiz de leçon, pas aux examens.",
    lecon:"Choisissez un numéro de leçon dans une matière de cette classe.",
    dates:"La fermeture doit être à venir et laisser toute la durée du quiz après son ouverture.",
    commence:"Un élève a déjà commencé ce quiz. Créez un nouveau quiz pour changer sa programmation.",
    questions:"Ajoutez au moins une question publiée.",
    double:"Un quiz gratuit est déjà publié pour cette leçon.",
    cloture:"La correction automatique à l’heure de fermeture n’est pas encore disponible.",
  };
  if (error || data !== "ok") retour(refus[String(data)] ?? "Impossible d’enregistrer la programmation du quiz.");
  await logAdminAction({actorId:acces.userId,action:"quiz.chrono_configured",resourceType:"quiz",resourceId:id,
    details:{minutes,ouvre,ferme,gratuit}});
  retour("Programmation enregistrée. Vérifiez si le quiz est publié.", true);
}
