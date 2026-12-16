"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { SYSTEMES_SPECIAL } from "@/lib/classe-examens";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";

function retour(message: string, ok = false): never {
  revalidatePath("/admin/special");
  redirect(`/admin/special?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}
const texte = (f: FormData, nom: string) => String(f.get(nom) ?? "").trim() || null;
function nombre(f: FormData, nom: string, libelle: string): number {
  const n = Number(String(f.get(nom) ?? "").replace(/\s/g, "").replace(",", ".") || NaN);
  if (!Number.isFinite(n)) retour(`${libelle} : écrivez un nombre.`);
  return n;
}
const id = (f: FormData, nom: string) => {
  const n = Number(f.get(nom));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const refus = (e: { code?: string; message?: string }) =>
  e.message?.includes("source_requise") ? "Vérifiez d’abord la source officielle de ce concours dans Administration, Concours."
    : e.code === "23505" ? "Cette ligne existe déjà."
      : e.code === "23514" ? "Une valeur est hors des limites autorisées. Les prix sont des multiples de 5, à partir de 200 FCFA."
        : "L’enregistrement a échoué. Vérifiez les champs.";

async function finir(action: string, resultat: { error: { code?: string; message?: string } | null }, message: string, details: Record<string, unknown>) {
  const acces = await requirePrincipalAdmin();
  if (resultat.error) retour(refus(resultat.error));
  await logAdminAction({ actorId: acces.userId, action, resourceType: "special", details });
  retour(message, true);
}

export async function reglerVente(f: FormData) {
  await requirePrincipalAdmin();
  const v = { vente_ouverte: f.get("vente_ouverte") === "on", abonnement_general_requis: f.get("abonnement_general_requis") === "on" };
  await finir("special.config.updated", await createAdminClient().from("special_config").update(v).eq("singleton", true), "Réglages enregistrés.", v);
}

/** Les mêmes systèmes que l'offre générale, ouverts ou fermés pour les matières payées. La base applique ce réglage. */
export async function reglerSystemes(f: FormData) {
  await requirePrincipalAdmin();
  const v = Object.fromEntries(SYSTEMES_SPECIAL.map((s) => [s, f.get(s) === "on"]));
  await finir("special.systems.updated", await createAdminClient().from("special_config").update(v).eq("singleton", true), "Systèmes enregistrés.", v);
}

export async function enregistrerFormule(f: FormData) {
  await requirePrincipalAdmin();
  const v = {
    nom: texte(f, "nom"), niveau: f.get("niveau") === "premium" ? "premium" : "standard", duree_jours: nombre(f, "duree_jours", "Durée"), seances: nombre(f, "seances", "Séances"),
    minutes: nombre(f, "minutes", "Minutes"), questions_jour: nombre(f, "questions_jour", "Questions par jour"),
    avantages: texte(f, "avantages"), active: f.get("active") === "on",
  };
  const table = createAdminClient().from("special_formules");
  const cle = id(f, "id");
  await finir("special.formula.saved", cle ? await table.update(v).eq("id", cle) : await table.insert(v), "Formule enregistrée.", v);
}

export async function ajouterTarif(f: FormData) {
  await requirePrincipalAdmin();
  // Portée : « scolaire », « scolaire:classe », « concours », « concours:numéro » ou « concours:numéro:spécialité ».
  const [parcours, a, b] = String(f.get("portee") ?? "").split(":");
  const v = {
    formule_id: id(f, "formule_id"), parcours,
    level_id: parcours === "scolaire" && a ? Number(a) : null,
    concours_id: parcours === "concours" && a ? Number(a) : null,
    specialite_id: parcours === "concours" && b ? Number(b) : null,
    subject_id: id(f, "subject_id"), prix_xof: nombre(f, "prix_xof", "Prix"),
  };
  await finir("special.price.created", await createAdminClient().from("special_tarifs").insert(v), "Tarif ajouté.", v);
}

export async function changerPrix(f: FormData) {
  await requirePrincipalAdmin();
  const v = { prix_xof: nombre(f, "prix_xof", "Prix") };
  await finir("special.price.updated", await createAdminClient().from("special_tarifs").update(v).eq("id", id(f, "id") ?? 0), "Prix modifié. Les abonnements déjà payés ne changent pas.", { id: id(f, "id"), ...v });
}

export async function ajouterReduction(f: FormData) {
  await requirePrincipalAdmin();
  const v = {
    nom: texte(f, "nom"), parcours: texte(f, "parcours"), min_matieres: nombre(f, "min_matieres", "Nombre de matières"),
    pct: nombre(f, "pct", "Réduction"), debut: texte(f, "debut"), fin: texte(f, "fin"),
  };
  await finir("special.discount.created", await createAdminClient().from("special_reductions").insert(v), "Réduction ajoutée.", v);
}

export async function ajouterMatiereConcours(f: FormData) {
  await requirePrincipalAdmin();
  const [concours, specialite] = String(f.get("concours") ?? "").split(":");
  const v = { concours_id: Number(concours) || null, specialite_id: Number(specialite) || null, subject_id: id(f, "subject_id") };
  await finir("special.contest_subject.created", await createAdminClient().from("concours_matieres").insert(v), "Matière ajoutée au concours.", v);
}

export async function reglerAgent(f: FormData) {
  await requirePrincipalAdmin();
  const subject_id = id(f, "subject_id") ?? 0;
  const agent_id = texte(f, "agent_id");
  const table = createAdminClient().from("special_agents");
  await finir("special.agent.updated", agent_id ? await table.upsert({ subject_id, agent_id }) : await table.delete().eq("subject_id", subject_id), "Règle d’attribution enregistrée.", { subject_id, agent_id });
}

const SUPPRIMABLES = { tarif: "special_tarifs", reduction: "special_reductions", matiere: "concours_matieres" } as const;
export async function supprimerLigne(f: FormData) {
  await requirePrincipalAdmin();
  const type = String(f.get("type"));
  if (!Object.hasOwn(SUPPRIMABLES, type)) retour("Élément introuvable.");
  const table = SUPPRIMABLES[type as keyof typeof SUPPRIMABLES];
  await finir(`${table}.deleted`, await createAdminClient().from(table).delete().eq("id", id(f, "id") ?? 0), "Ligne supprimée.", { id: id(f, "id") });
}

export async function annulerCommande(f: FormData) {
  await requirePrincipalAdmin();
  const payment = String(f.get("payment_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(payment)) retour("Commande introuvable.");
  const motif = texte(f, "motif");
  const { data, error } = await createAdminClient().rpc("special_annuler", { p_payment: payment, p_motif: motif });
  if (!error && data !== "ok") retour(data === "motif" ? "Indiquez le motif ou la référence du remboursement." : "Cette commande ne peut pas être annulée.");
  await finir("special.order.cancelled", { error }, "Commande annulée : droits retirés, commission annulée, récompenses rendues.", { payment, motif });
}
