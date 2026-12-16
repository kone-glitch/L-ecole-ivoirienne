"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { clairEstPrive } from "@/lib/clair-prive";
import { lireProgrammes, telechargerProgrammes } from "@/lib/ia/programme-clair";

function retour(message: string, ok = false): never {
  revalidatePath("/admin/intelligence/programmes");
  redirect(`/admin/intelligence/programmes?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function importerProgrammes() {
  const acces = await requirePrincipalAdmin();
  const admin = createAdminClient();
  const [niveaux, matieres, fichier] = await Promise.all([
    admin.from("levels").select("id, code"),
    admin.from("subjects").select("id, slug"),
    telechargerProgrammes(),
  ]);
  if (!fichier.ok) retour(fichier.erreur);
  if (niveaux.error || matieres.error) retour("Les classes et matières n'ont pas pu être lues.");

  const lecture = lireProgrammes(fichier.texte, niveaux.data, matieres.data, clairEstPrive());
  if (!lecture.ok) {
    const reste = lecture.erreurs.length - 5;
    retour(
      `Import refusé, rien n'a changé. ${lecture.erreurs.slice(0, 5).join(" ")}${reste > 0 ? ` Et ${reste} autre(s) erreur(s).` : ""}`,
    );
  }

  const { data, error } = await admin.rpc("ai_programme_import", { p_lecons: lecture.lecons });
  if (error) retour("Les propositions n'ont pas pu être enregistrées.");
  await logAdminAction({
    actorId: acces.userId,
    action: "ai.programme.imported",
    resourceType: "ai_programme_proposals",
    details: { lecons: data },
  });
  retour(`${data} leçon(s) lue(s) sur Clair. Vérifie-les, puis valide chaque matière.`, true);
}

function groupe(formData: FormData) {
  const niveau = Number(formData.get("level_id"));
  const matiere = Number(formData.get("subject_id"));
  if (!Number.isInteger(niveau) || !Number.isInteger(matiere) || niveau < 1 || matiere < 1) retour("Matière invalide.");
  return { niveau, matiere };
}

export async function validerProgramme(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const { niveau, matiere } = groupe(formData);
  const { data, error } = await createAdminClient().rpc("ai_programme_validate", {
    p_level: niveau,
    p_subject: matiere,
    p_fingerprint: String(formData.get("empreinte") ?? ""),
    p_admin: acces.userId,
  });
  if (error) retour("Le programme n'a pas pu être validé.");
  if (data !== "ok") retour("Le programme a changé depuis l'affichage de la page. Relis-le, puis valide de nouveau.");
  await logAdminAction({
    actorId: acces.userId,
    action: "ai.programme.validated",
    resourceType: "chapters",
    resourceId: `${niveau}-${matiere}`,
  });
  retour("Programme validé.", true);
}

export async function suspendreProgramme(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const { niveau, matiere } = groupe(formData);
  const { data, error } = await createAdminClient().rpc("ai_programme_suspend", { p_level: niveau, p_subject: matiere });
  if (error) retour("Le programme n'a pas pu être suspendu.");
  await logAdminAction({
    actorId: acces.userId,
    action: "ai.programme.suspended",
    resourceType: "chapters",
    resourceId: `${niveau}-${matiere}`,
    details: { lecons: data },
  });
  retour(`Programme suspendu : ${data} leçon(s).`, true);
}
