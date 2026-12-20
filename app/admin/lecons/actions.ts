"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireFichierLecons, TAILLE_MAX_COURS } from "@/lib/ia/cours-clair";
import { lireQuiz, melanger, QUESTIONS_MIN } from "@/lib/quiz";
import { lirePositions } from "@/lib/ordre-lecons";
import { calendrier, dansHeures, dateHeure, lireDateHeure, RYTHMES, type Rythme } from "@/lib/publication-lecons";

const PAGE = "/admin/lecons";
const entier = (v: FormDataEntryValue | null) => (typeof v === "string" && /^[1-9]\d{0,5}$/.test(v) ? Number(v) : null);

function retour(chemin: string, message: string, ok = false, ancre = ""): never {
  revalidatePath(PAGE);
  revalidatePath("/admin/bibliotheque");
  redirect(`${PAGE}?${chemin}${chemin ? "&" : ""}${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}${ancre}`);
}

function cible(acteur: string, formData: FormData) {
  const classe = entier(formData.get("classe"));
  const matiere = entier(formData.get("matiere"));
  if (!classe || !matiere) retour("", "Choisis une classe et une matière.");
  const bloc = formData.get("bloc");
  const suffixe = bloc === "physique" || bloc === "chimie" || bloc === "gestion" ? `&bloc=${bloc}` : "";
  return { acteur, classe, matiere, chemin: `classe=${classe}&matiere=${matiere}${suffixe}` };
}

async function enregistrer(
  o: ReturnType<typeof cible>,
  action: "publier" | "verrouiller" | "programmer",
  plan: { no: number; le?: string }[],
  ancre = "",
) {
  const { data, error } = await createAdminClient().rpc("lecons_publication", { p_level: o.classe, p_subject: o.matiere, p_action: action, p_plan: plan });
  if (error)
    retour(o.chemin, error.message.includes("DATE")
      ? "Choisis une date et une heure à venir, dans les deux ans."
      : "Rien n'a changé : l'enregistrement a échoué. Réessaie.", false, ancre);
  if (!data) retour(o.chemin, "Rien n'a changé : l'état de cette leçon était déjà différent. Vérifie la page.", false, ancre);
  await logAdminAction({
    actorId: o.acteur,
    action: "lesson.publication.updated",
    resourceType: "resources",
    details: { level_id: o.classe, subject_id: o.matiere, action, lecons: plan.map((p) => p.no) },
  });
}

export async function gererLecon(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const o = cible(acces.userId, formData);
  const no = entier(formData.get("no"));
  if (!no) retour(o.chemin, "Leçon introuvable.");
  const ancre = `#lecon-${no}`;
  const action = String(formData.get("action"));
  if (action === "publier" || action === "verrouiller") {
    await enregistrer(o, action, [{ no }], ancre);
    retour(o.chemin, action === "publier" ? "Leçon publiée." : "Leçon verrouillée. Les élèves ne la voient pas.", true, ancre);
  }
  const le = action === "delai" ? dansHeures(formData.get("dans"), new Date()) : action === "date" ? lireDateHeure(formData.get("quand")) : null;
  if (!le) retour(o.chemin, "Choisis une date et une heure.", false, ancre);
  await enregistrer(o, "programmer", [{ no, le: le.toISOString() }], ancre);
  retour(o.chemin, `Leçon programmée : elle se publiera seule ${dateHeure(le.toISOString())}.`, true, ancre);
}

export async function programmerMatiere(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const o = cible(acces.userId, formData);
  const debut = lireDateHeure(formData.get("quand"));
  const rythme = String(formData.get("rythme"));
  if (!debut || !Object.hasOwn(RYTHMES, rythme)) retour(o.chemin, "Choisis la date, l'heure et le rythme.");
  const { data, error } = await createAdminClient().from("resources").select("lecon_no")
    .eq("level_id", o.classe).eq("subject_id", o.matiere).eq("published", false).not("lecon_no", "is", null).limit(1000);
  if (error) retour(o.chemin, "Les leçons n'ont pas pu être lues. Réessaie.");
  const plan = calendrier([...new Set((data ?? []).map((r) => Number(r.lecon_no)))], debut, rythme as Rythme);
  if (!plan.length) retour(o.chemin, "Aucune leçon verrouillée à programmer.");
  await enregistrer(o, "programmer", plan);
  retour(o.chemin, `${plan.length} leçon(s) programmée(s), de ${dateHeure(plan[0].le)} à ${dateHeure(plan[plan.length - 1].le)}.`, true);
}

/** Les leçons du fichier entrent verrouillées. Une leçon déjà présente est corrigée et garde son état. */
export async function ajouterLecons(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const fichier = formData.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) retour("", "Choisis le fichier de leçons (.json).");
  if (fichier.size > TAILLE_MAX_COURS) retour("", "Le fichier dépasse 4 Mo. Envoie-le en plusieurs parties.");
  const admin = createAdminClient();
  const [niveaux, matieres] = await Promise.all([admin.from("levels").select("id, code"), admin.from("subjects").select("id, slug")]);
  if (niveaux.error || matieres.error) retour("", "Les classes et les matières n'ont pas pu être lues.");
  const lecture = lireFichierLecons(await fichier.text(), niveaux.data, matieres.data);
  if (!lecture.ok) retour("", `Fichier refusé, rien n'a changé. ${lecture.erreurs.slice(0, 5).join(" ")}`);
  const sansNumero = lecture.lecons.find((l) => !l.numero);
  if (sansNumero) retour("", `Fichier refusé, rien n'a changé. « ${sansNumero.titre} » n'a pas de numéro de leçon.`);
  const quiz = lecture.lecons.filter((l) => l.quiz).map((l) => ({ l, ...lireQuiz(l.quiz!, QUESTIONS_MIN) }));
  const mauvais = quiz.find((x) => x.erreurs.length);
  if (mauvais) retour("", `Fichier refusé, rien n'a changé. Quiz de « ${mauvais.l.titre} » : ${mauvais.erreurs.slice(0, 3).join(" ")}`);
  const lignes = lecture.lecons.flatMap((l) => l.level_ids.map((level_id) => ({
    level_id, cle_lecon: l.id, lecon_no: l.numero, subject_id: l.subject_id, title: l.titre,
    type: l.genre === "exercice" ? "exercice" : "cours", access_tier: l.offre, body: l.contenu, source: l.source,
  })));
  // Une seule écriture : tout entre, ou rien. « published » est absent : une nouvelle leçon est verrouillée, une ancienne garde son état.
  const { error } = await admin.from("resources").upsert(lignes, { onConflict: "level_id,cle_lecon" });
  if (error) retour("", "Les leçons n'ont pas pu être enregistrées. Rien n'a changé.");
  // Le quiz suit sa leçon : un par classe, remplacé s'il existe, ouvert seulement si la leçon l'est déjà.
  let quizEnregistres = 0;
  for (const { l, questions } of quiz) {
    for (const level_id of l.level_ids) {
      const [{ data: existant }, { data: textes }] = await Promise.all([
        admin.from("quiz").select("id").eq("level_id", level_id).eq("subject_id", l.subject_id).eq("lecon_no", l.numero!).is("duree_minutes", null).limit(1).maybeSingle(),
        admin.from("resources").select("published").eq("level_id", level_id).eq("subject_id", l.subject_id).eq("lecon_no", l.numero!),
      ]);
      const { data: id, error: erreurQuiz } = await admin.rpc("quiz_enregistrer", {
        p_id: existant?.id ?? null, p_title: l.titre.slice(0, 120), p_level: level_id, p_subject: l.subject_id,
        p_questions: questions.map((q) => melanger(q)), p_duree: null, p_giga: false, p_sujet: null, p_offre: "standard",
      });
      const ouverte = !!textes?.length && textes.every((t) => t.published);
      const suite = id && !erreurQuiz
        ? await admin.from("quiz").update({ lecon: l.titre.slice(0, 120), lecon_no: l.numero, published: ouverte }).eq("id", id)
        : { error: erreurQuiz };
      if (suite.error) retour("", `Les textes sont enregistrés, mais le quiz de « ${l.titre} » n'a pas pu l'être. Renvoie le même fichier.`);
      quizEnregistres++;
    }
  }
  await logAdminAction({ actorId: acces.userId, action: "lesson.imported", resourceType: "resources", details: { textes: lignes.length, quiz: quizEnregistres } });
  retour("", `${lignes.length} texte(s) et ${quizEnregistres} quiz enregistré(s). Les nouvelles leçons sont verrouillées.`, true);
}

/** Classe l’affichage seulement : les dates et les rattachements restent intacts. */
export async function reglerOrdreLecons(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const o = cible(acces.userId, formData);
  const ordre = lirePositions(formData);
  if (!ordre) retour(o.chemin, "Donne une position différente à chaque leçon à classer, entre 1 et 200.");
  const { data, error } = await createAdminClient().rpc("ordre_lecons_regler", {
    p_level: o.classe, p_subject: o.matiere, p_ordre: ordre,
  });
  if (error || data !== ordre.length) retour(o.chemin, "L’ordre n’a pas pu être enregistré. Rien n’a changé.");
  await logAdminAction({ actorId: acces.userId, action: "lesson.order.updated", resourceType: "resources",
    details: { level_id: o.classe, subject_id: o.matiere, positions: ordre } });
  revalidatePath("/eleve/bibliotheque");
  retour(o.chemin, "Ordre enregistré. Les dates et les quiz restent rattachés à leurs cours.", true);
}
