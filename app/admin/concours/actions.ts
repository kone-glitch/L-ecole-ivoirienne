"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { slugValide } from "@/lib/concours/regles";
import { createAdminClient } from "@/lib/supabase/admin";

function retour(message: string, ok = false): never {
  revalidatePath("/admin/concours");
  redirect(`/admin/concours?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

const texte = (f: FormData, nom: string) => String(f.get(nom) ?? "").replace(/\r\n/g, "\n").trim() || null;
const numero = (f: FormData, nom: string) => {
  const n = Number(f.get(nom));
  if (!Number.isInteger(n) || n < 1) retour("Élément introuvable.");
  return n;
};
// La base refuse toute information officielle sans lien https ni date de vérification.
const refus = (code?: string) =>
  code === "23514" ? "Refusé : une information officielle exige un lien https vers la source et une date de vérification."
    : code === "23505" ? "Cet élément existe déjà."
      : code === "23503" ? "Impossible : des candidats utilisent cet élément."
        : "L’enregistrement a échoué. Vérifie les champs.";

async function noter(actorId: string, action: string, resourceId: string) {
  await logAdminAction({ actorId, action, resourceType: "concours", resourceId });
}

export async function ajouterConcours(f: FormData) {
  const acces = await requirePrincipalAdmin();
  const nom = texte(f, "nom") ?? "";
  const slug = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  if (nom.length < 3 || !slugValide(slug)) retour("Écris le nom du concours, en commençant par une lettre.");
  const { error } = await createAdminClient().from("concours").insert({ nom, slug });
  if (error) retour(refus(error.code));
  await noter(acces.userId, "concours.created", slug);
  retour("Concours ajouté, non publié. VICTOR en est le tuteur par défaut.", true);
}

export async function enregistrerConcours(f: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = numero(f, "id");
  const { data, error } = await createAdminClient().from("concours").update({
    nom: texte(f, "nom"), organisme: texte(f, "organisme"), agent_id: texte(f, "agent_id"), niveau: texte(f, "niveau"),
    diplomes: texte(f, "diplomes"), conditions: texte(f, "conditions"), epreuves: texte(f, "epreuves"), documents: texte(f, "documents"),
    programme_url: texte(f, "programme_url"), source_url: texte(f, "source_url"), verifie_le: texte(f, "verifie_le"),
    publie: f.get("publie") === "on",
  }).eq("id", id).select("id").maybeSingle();
  if (error || !data) retour(refus(error?.code));
  await noter(acces.userId, "concours.updated", String(id));
  retour("Concours enregistré.", true);
}

export async function enregistrerSession(f: FormData) {
  const acces = await requirePrincipalAdmin();
  const frais = texte(f, "frais_xof");
  if (frais && !/^\d{1,7}$/.test(frais)) retour("Frais : écris un nombre en FCFA.");
  const valeurs = {
    concours_id: numero(f, "concours_id"), libelle: texte(f, "libelle"), statut: texte(f, "statut"),
    debut: texte(f, "debut"), fin: texte(f, "fin"), frais_xof: frais ? Number(frais) : null,
    source_url: texte(f, "source_url"), verifie_le: texte(f, "verifie_le"),
  };
  const table = createAdminClient().from("concours_sessions");
  const { error } = f.get("id") ? await table.update(valeurs).eq("id", numero(f, "id")) : await table.insert(valeurs);
  if (error) retour(refus(error.code));
  await noter(acces.userId, "concours.session.saved", String(valeurs.concours_id));
  retour("Session enregistrée.", true);
}

export async function ajouterSpecialite(f: FormData) {
  const acces = await requirePrincipalAdmin();
  const concours_id = numero(f, "concours_id");
  const { error } = await createAdminClient().from("concours_specialites").insert({ concours_id, nom: texte(f, "nom") });
  if (error) retour(refus(error.code));
  await noter(acces.userId, "concours.speciality.created", String(concours_id));
  retour("Spécialité ajoutée.", true);
}

export async function supprimerElement(f: FormData) {
  const acces = await requirePrincipalAdmin();
  const table = f.get("type") === "session" ? "concours_sessions" : "concours_specialites";
  const id = numero(f, "id");
  const { error } = await createAdminClient().from(table).delete().eq("id", id);
  if (error) retour(refus(error.code));
  await noter(acces.userId, `${table}.deleted`, String(id));
  retour("Élément supprimé.", true);
}

export async function reglerMaximum(f: FormData) {
  const acces = await requirePrincipalAdmin();
  const max_parcours = Number(f.get("max_parcours"));
  if (!Number.isInteger(max_parcours) || max_parcours < 1 || max_parcours > 10) retour("Choisis un nombre entre 1 et 10.");
  const { error } = await createAdminClient().from("concours_reglages").update({ max_parcours }).eq("singleton", true);
  if (error) retour(refus(error.code));
  await noter(acces.userId, "concours.limit.updated", String(max_parcours));
  retour("Limite enregistrée.", true);
}
