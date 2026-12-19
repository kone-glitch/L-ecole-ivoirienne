"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Statut = "non_configure" | "indisponible" | "bloque";
type DevoirPublic = {
  questions: { id: string; question: string; choices: string[] }[];
  resultat?: { note: number; corrige?: string | null; details: { id: string; bonne: number; corrige: string }[] };
};
export type EtatParcours = { statut: Statut } | {
  statut: "ok"; serveur: string; ouvertures: (string | null)[]; fin: string | null;
  texte: string | null; quiz: string | null; publication: string; devoir: DevoirPublic | null; note_quiz: number | null;
};
export async function agirParcours(id: string, action: "lire" | "ouvrir" | "finir" | "rendre", seance?: number, reponses?: Record<string, number>): Promise<EtatParcours> {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id) || !["lire","ouvrir","finir","rendre"].includes(action)) return { statut:"indisponible" };
  if (action==="ouvrir" && ![1,2,3].includes(seance ?? 0)) return { statut:"bloque" };
  if (action==="rendre" && (!reponses || typeof reponses !== "object" || Object.keys(reponses).length > 50 ||
    Object.entries(reponses).some(([k,v])=>!/^q[1-9][0-9]?$/.test(k)||!Number.isInteger(v)||v<0||v>5))) return { statut:"bloque" };
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return {statut:"indisponible"};
  const admin=createAdminClient();
  // Ne pas ajouter de droit de lecture : réutiliser la RLS et la découverte autorisée du site.
  const {data:visible,error:lecture}=await supabase.from("resources").select("id").eq("id",id).maybeSingle();
  if(lecture||!visible){
    const {data:decouverte}=await supabase.rpc("bibliotheque_decouverte",{p_ressource:id}).maybeSingle();
    if(!decouverte)return {statut:"non_configure"};
  }
  const {data,error}=await admin.rpc("parcours_lecon_agir",{p_eleve:user.id,p_ressource:id,p_action:action,p_seance:seance??null,p_reponses:reponses??null});
  // Permet de déployer la lecture sans modifier les cours tant que la migration n'est pas appliquée.
  if(error?.code==="PGRST202")return {statut:"non_configure"};
  if(error||!data)return {statut:"indisponible"};
  return data as EtatParcours;
}
