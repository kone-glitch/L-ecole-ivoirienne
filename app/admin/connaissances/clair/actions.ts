"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireCours, TAILLE_MAX_COURS, type OrigineCours } from "@/lib/ia/cours-clair";
import { clairEstPrive } from "@/lib/clair-prive";
import { telechargerClair } from "@/lib/ia/programme-clair";

const PAGE = "/admin/connaissances/clair";

function retour(message: string, ok = false): never {
  revalidatePath(PAGE);
  revalidatePath("/admin/connaissances");
  redirect(`${PAGE}?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

async function enregistrer(origine: OrigineCours, texte: string, acteur: string) {
  const admin = createAdminClient();
  const [niveaux, matieres, concours] = await Promise.all([
    admin.from("levels").select("id, code"),
    admin.from("subjects").select("id, slug"),
    admin.from("concours").select("id, slug"),
  ]);
  if (niveaux.error || matieres.error || concours.error) retour("Les classes, matières et concours n'ont pas pu être lues.");
  const lecture = lireCours(texte, origine, niveaux.data, matieres.data, concours.data, origine === "clair" && clairEstPrive());
  if (!lecture.ok) {
    const reste = lecture.erreurs.length - 5;
    retour(
      `Lecture refusée, rien n'a changé. ${lecture.erreurs.slice(0, 5).join(" ")}${reste > 0 ? ` Et ${reste} autre(s) erreur(s).` : ""}`,
    );
  }
  const { data, error } = await admin.rpc("clair_importer", { p_origine: origine, p_lecons: lecture.lecons });
  if (error) retour("Les leçons n'ont pas pu être enregistrées.");
  await logAdminAction({
    actorId: acteur,
    action: "ai.lessons.imported",
    resourceType: "clair_propositions",
    details: { origine, lecons: data },
  });
  retour(`${data} leçon(s) lue(s). Relis-les, puis valide celles que le tuteur peut utiliser.`, true);
}

export async function lireClair() {
  const acces = await requirePrincipalAdmin();
  const fichier = await telechargerClair("cours.json", TAILLE_MAX_COURS);
  if (!fichier.ok) retour(fichier.erreur);
  await enregistrer("clair", fichier.texte, acces.userId);
}

export async function envoyerCours(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const fichier = formData.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) retour("Choisis un fichier de cours (.json).");
  if (fichier.size > TAILLE_MAX_COURS) retour("Le fichier dépasse 4 Mo. Envoie-le en plusieurs parties.");
  await enregistrer("fichier", await fichier.text(), acces.userId);
}

export async function validerCours(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const lecons = formData.getAll("lecon").map((v) => {
    const [origine, id, empreinte] = String(v).split("|");
    return { origine, id, empreinte };
  });
  if (lecons.length === 0) retour("Coche au moins une leçon.");
  const { data, error } = await createAdminClient().rpc("clair_valider", { p_lecons: lecons, p_admin: acces.userId });
  if (error)
    retour(
      error.message.includes("LECON_CHANGEE")
        ? "Une leçon a changé depuis l'affichage de la page. Relis-la, puis valide de nouveau."
        : error.message.includes("MATIERE_HORS_CONCOURS")
          ? "Rien n'a été validé : une leçon porte sur une matière absente du programme vérifié de son concours. Vérifie d'abord la source officielle et les matières dans Concours et LEI Spécial."
          : "Les leçons n'ont pas pu être validées.",
    );
  await logAdminAction({
    actorId: acces.userId,
    action: "ai.lessons.validated",
    resourceType: "ai_knowledge",
    details: { lecons: lecons.map((l) => l.id).slice(0, 100), total: data },
  });
  retour(`${data} leçon(s) validée(s). Le tuteur les utilise dès maintenant.`, true);
}

export async function desactiverCours(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "");
  const { data, error } = await createAdminClient().rpc("clair_desactiver", {
    p_origine: String(formData.get("origine") ?? ""),
    p_id: id,
  });
  if (error || !data) retour("Cette leçon n'a pas pu être désactivée.");
  await logAdminAction({
    actorId: acces.userId,
    action: "ai.lessons.disabled",
    resourceType: "ai_knowledge",
    resourceId: id,
  });
  retour("Leçon désactivée : le tuteur ne l'utilise plus.", true);
}
