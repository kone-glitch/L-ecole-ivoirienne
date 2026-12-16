"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireCours, TAILLE_MAX_COURS } from "@/lib/ia/cours-clair";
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
  return { acteur, classe, matiere, chemin: `classe=${classe}&matiere=${matiere}` };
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
    retour(o.chemin, action === "publier" ? `Leçon ${no} publiée.` : `Leçon ${no} verrouillée. Les élèves ne la voient pas.`, true, ancre);
  }
  const le = action === "delai" ? dansHeures(formData.get("dans"), new Date()) : action === "date" ? lireDateHeure(formData.get("quand")) : null;
  if (!le) retour(o.chemin, "Choisis une date et une heure.", false, ancre);
  await enregistrer(o, "programmer", [{ no, le: le.toISOString() }], ancre);
  retour(o.chemin, `Leçon ${no} programmée : elle se publiera seule ${dateHeure(le.toISOString())}.`, true, ancre);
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
  const lecture = lireCours(await fichier.text(), "fichier", niveaux.data, matieres.data);
  if (!lecture.ok) retour("", `Fichier refusé, rien n'a changé. ${lecture.erreurs.slice(0, 5).join(" ")}`);
  const sansNumero = lecture.lecons.find((l) => !l.numero);
  if (sansNumero) retour("", `Fichier refusé, rien n'a changé. « ${sansNumero.titre} » n'a pas de numéro de leçon.`);
  const lignes = lecture.lecons.flatMap((l) => l.level_ids.map((level_id) => ({
    level_id, cle_lecon: l.id, lecon_no: l.numero, subject_id: l.subject_id, title: l.titre,
    type: l.genre === "exercice" ? "exercice" : "cours", access_tier: l.offre, body: l.contenu, source: l.source,
  })));
  // Une seule écriture : tout entre, ou rien. « published » est absent : une nouvelle leçon est verrouillée, une ancienne garde son état.
  const { error } = await admin.from("resources").upsert(lignes, { onConflict: "level_id,cle_lecon" });
  if (error) retour("", "Les leçons n'ont pas pu être enregistrées. Rien n'a changé.");
  await logAdminAction({ actorId: acces.userId, action: "lesson.imported", resourceType: "resources", details: { textes: lignes.length } });
  retour("", `${lignes.length} texte(s) enregistré(s). Les nouvelles leçons sont verrouillées.`, true);
}
