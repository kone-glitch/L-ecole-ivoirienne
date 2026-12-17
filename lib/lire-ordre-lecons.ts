import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PositionsMatieres } from "@/lib/ordre-lecons";

export async function lireOrdreLecons(classe: number, matiere?: number) {
  let requete = createAdminClient().from("ordre_lecons").select("subject_id,lecon_no,position").eq("level_id", classe).limit(2500);
  if (matiere) requete = requete.eq("subject_id", matiere);
  const { data, error } = await requete;
  const positions: PositionsMatieres = {};
  if (!error) for (const ligne of data ?? []) (positions[ligne.subject_id] ??= {})[ligne.lecon_no] = ligne.position;
  return { positions, erreur: Boolean(error) };
}
