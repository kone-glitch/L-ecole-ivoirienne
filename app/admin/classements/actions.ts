"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAdminAction } from "@/lib/admin-audit";
import { requireAdminPermission } from "@/lib/admin-access";
import { classer, premiers } from "@/lib/classement";
import { elevesInscrits, notesClasse, reglagesClassement } from "@/lib/classe-examens";
import { createAdminClient } from "@/lib/supabase/admin";

function retour(message: string, ok = false): never {
  redirect(`/admin/classements?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function changerVisibilite(formData: FormData) {
  const acces = await requireAdminPermission("users:manage");
  const visible = formData.get("public") === "oui";
  const { error } = await createAdminClient().from("classement_reglages").update({ public: visible }).eq("singleton", true);
  if (error) retour("Le réglage n’a pas pu être enregistré.");
  await logAdminAction({ actorId: acces.userId, action: "ranking.visibility.updated", resourceType: "classement", resourceId: "reglages", details: { public: visible } });
  revalidatePath("/eleve", "layout");
  retour(visible ? "Le classement est public : les élèves voient tous les rangs." : "Le classement est masqué : chaque élève voit seulement son rang.", true);
}

export async function enregistrerReglages(formData: FormData) {
  const acces = await requireAdminPermission("users:manage");
  const entier = (cle: string, min: number, max: number) => {
    const texte = String(formData.get(cle) ?? "").trim();
    return /^\d{1,2}$/.test(texte) && Number(texte) >= min && Number(texte) <= max ? Number(texte) : null;
  };
  const coefQuiz = entier("coef_quiz", 0, 10);
  const coefExamen = entier("coef_examen", 0, 10);
  const minimum = entier("min_epreuves", 1, 50);
  const jours = entier("jours", 1, 90);
  const offre = String(formData.get("offre"));
  if (coefQuiz === null || coefExamen === null || coefQuiz + coefExamen === 0)
    retour("Les coefficients vont de 0 à 10, avec au moins un coefficient au-dessus de 0.");
  if (minimum === null) retour("Le nombre minimum d’épreuves va de 1 à 50.");
  if (jours === null || !["standard", "premium"].includes(offre)) retour("La récompense dure de 1 à 90 jours.");
  const reglages = {
    coef_quiz: coefQuiz,
    coef_examen: coefExamen,
    min_epreuves: minimum,
    recompense_active: formData.get("active") === "on",
    recompense_offre: offre,
    recompense_jours: jours,
  };
  const { error } = await createAdminClient().from("classement_reglages").update(reglages).eq("singleton", true);
  if (error) retour("Les réglages n’ont pas pu être enregistrés.");
  await logAdminAction({ actorId: acces.userId, action: "ranking.settings.updated", resourceType: "classement", resourceId: "reglages", details: reglages });
  revalidatePath("/eleve", "layout");
  retour("Réglages enregistrés.", true);
}

// Le premier est recalculé ici. La page renvoie ce qu'elle a montré, pour refuser si quelque chose a changé entre-temps.
export async function cloturerPeriode(formData: FormData) {
  const acces = await requireAdminPermission("users:manage");
  const [reglages, eleves, notes] = await Promise.all([reglagesClassement(), elevesInscrits(null), notesClasse(null)]);
  if (!reglages || !eleves || !notes) retour("Le classement n’a pas pu être calculé. Réessayez.");
  // La récompense est facultative : le bouton choisi décide, même si la règle est active.
  const gagnants = reglages.recompense_active && formData.get("donner") === "oui"
    ? premiers(classer(eleves, notes, { quiz: reglages.coef_quiz, examen: reglages.coef_examen }), reglages.min_epreuves)
    : [];
  const ids = gagnants.map((g) => g.eleveId).sort();
  if (formData.get("donner") === "oui" && !ids.length) retour("Aucun élève n’a encore fait assez d’épreuves.");
  const montre = [ids.join(","), reglages.recompense_active, reglages.recompense_offre, reglages.recompense_jours].join("|");
  if ((ids.length > 0 && formData.get("montre") !== montre) || formData.get("debut") !== reglages.periode_debut)
    retour("Le classement ou les réglages ont changé. Vérifiez puis recommencez.");
  const { data, error } = await createAdminClient().rpc("classement_cloturer", { p_debut: reglages.periode_debut, p_gagnants: ids });
  if (error || data !== "ok")
    retour("La période n’a pas pu être terminée. Rien n’a été donné.");
  await logAdminAction({
    actorId: acces.userId,
    action: "ranking.period.closed",
    resourceType: "classement",
    resourceId: "periode",
    details: { gagnants: ids, offre: ids.length ? reglages.recompense_offre : null, jours: ids.length ? reglages.recompense_jours : null },
  });
  revalidatePath("/eleve", "layout");
  retour(ids.length ? `Récompense donnée à ${gagnants.map((g) => g.nom).join(", ")}. Nouvelle période commencée.` : "Nouvelle période commencée, sans récompense.", true);
}

// Notes des giga examens, saisies directement dans le tableau de la classe. Les moyennes sont recalculées à l'affichage.
export async function enregistrerTableau(_: { erreur: string; ok: string }, formData: FormData): Promise<{ erreur: string; ok: string }> {
  const acces = await requireAdminPermission("content:manage");
  const parExamen = new Map<string, Record<string, string>>();
  for (const [cle, valeur] of formData) {
    const m = /^note-([0-9a-f-]{36})-([0-9a-f-]{36})$/.exec(cle);
    if (!m) continue;
    const note = String(valeur).trim().replace(",", ".");
    if (note && (!/^\d{1,2}(\.\d{1,2})?$/.test(note) || Number(note) > 20))
      return { erreur: `« ${String(valeur).trim()} » n’est pas une note entre 0 et 20. Rien n’a été enregistré.`, ok: "" };
    parExamen.set(m[1], { ...parExamen.get(m[1]), [m[2]]: note });
  }
  if (!parExamen.size) return { erreur: "Aucune note à enregistrer.", ok: "" };
  for (const [quiz, notes] of parExamen) {
    const { data, error } = await createAdminClient().rpc("examen_notes_giga", { p_quiz: quiz, p_notes: notes });
    if (error || !data) return { erreur: "Une partie des notes n’a pas pu être enregistrée. Réessayez.", ok: "" };
    await logAdminAction({
      actorId: acces.userId,
      action: "examen.marks.saved",
      resourceType: "quiz",
      resourceId: quiz,
      details: { copies: Object.values(notes).filter(Boolean).length },
    });
  }
  revalidatePath("/admin/classements");
  return { erreur: "", ok: "Notes enregistrées, moyennes calculées." };
}
