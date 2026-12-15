import "server-only";

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SessionConcours } from "./regles";

export type Agent = { name: string; role_title: string; color: string };
export type Concours = {
  id: number;
  slug: string;
  nom: string;
  organisme: string | null;
  niveau: string | null;
  conditions: string | null;
  diplomes: string | null;
  epreuves: string | null;
  documents: string | null;
  programme_url: string | null;
  source_url: string | null;
  verifie_le: string | null;
  publie: boolean;
  agent_id: string;
  agent: Agent;
  sessions: SessionConcours[];
  specialites: { id: number; nom: string }[];
};

const COLONNES =
  "id, slug, nom, organisme, niveau, conditions, diplomes, epreuves, documents, programme_url, source_url, verifie_le, publie, agent_id, agent:ai_agents!concours_agent_id_fkey(name, role_title, color), sessions:concours_sessions!concours_sessions_concours_id_fkey(id, libelle, statut, debut, fin, frais_xof, source_url, verifie_le), specialites:concours_specialites!concours_specialites_concours_id_fkey(id, nom)";

/** Concours publiés, ou tous pour l'administration. null : catalogue indisponible. */
export const listerConcours = cache(async (tous = false): Promise<Concours[] | null> => {
  let requete = createAdminClient().from("concours").select(COLONNES).order("position").order("nom");
  if (!tous) requete = requete.eq("publie", true);
  const { data, error } = await requete;
  if (error) {
    console.error("[concours] Catalogue indisponible", error.code);
    return null;
  }
  return data as unknown as Concours[];
});

export type Parcours = {
  id: number;
  specialite_id: number | null;
  niveau_etudes: string | null;
  diplome: string | null;
  difficultes: string | null;
  objectifs: string | null;
  jours: number[];
  moment: string | null;
  entretien_le: string | null;
  concours: Concours;
};

/** Parcours actifs du candidat connecté. Le tuteur vient toujours du concours. */
export async function parcoursDe(candidatId: string): Promise<Parcours[]> {
  const { data, error } = await createAdminClient()
    .from("parcours_concours")
    .select(`id, specialite_id, niveau_etudes, diplome, difficultes, objectifs, jours, moment, entretien_le, concours:concours!parcours_concours_concours_id_fkey(${COLONNES})`)
    .eq("candidat_id", candidatId)
    .eq("actif", true)
    .order("cree_le");
  if (error) throw new Error("Parcours indisponible.");
  return data as unknown as Parcours[];
}

export async function rejoindreConcours(candidatId: string, slug: string): Promise<string> {
  const { data, error } = await createAdminClient().rpc("concours_rejoindre", { p_candidat: candidatId, p_slug: slug });
  return error ? "erreur" : String(data);
}

export const MESSAGES_REJOINDRE: Record<string, string> = {
  compte: "Ce compte ne peut pas préparer un concours.",
  introuvable: "Ce concours n’est pas disponible.",
  limite: "Tu prépares déjà le nombre de concours autorisé. Arrête d’abord un parcours dans ton espace.",
  erreur: "Le parcours n’a pas pu être ouvert. Réessaie dans un instant.",
};
