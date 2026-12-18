"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { citeLecon } from "@/lib/quiz";

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const RACINE = "/admin/quiz/redige";
const champ = (f: FormData, n: string) => String(f.get(n) ?? "").trim();
const erreur = (chemin:string,message:string): never => redirect(chemin+"?erreur="+encodeURIComponent(message));

export async function creerRedige(form: FormData): Promise<void> {
  const {userId} = await requireAdminPermission("content:manage");
  const titre=champ(form,"titre"), sujet=champ(form,"sujet"), classe=Number(champ(form,"classe")),
    matiere=Number(champ(form,"matiere")), duree=Number(champ(form,"duree")), offre=champ(form,"offre");
  if (citeLecon(titre)) erreur(RACINE,"Le titre annoncé ne doit pas citer une leçon.");
  if (![classe,matiere,duree].every(Number.isSafeInteger) || duree<5 || duree>720 || !["standard","premium"].includes(offre))
    erreur(RACINE,"Vérifiez la classe, la matière et la durée.");
  const {data,error}=await createAdminClient().rpc("examen_redige_creer",{p_titre:titre,p_niveau:classe,p_matiere:matiere,p_minutes:duree,p_offre:offre,p_sujet:sujet});
  if (error || !data) erreur(RACINE,"L’examen n’a pas été créé. Vérifiez la matière de la classe et l’énoncé.");
  await logAdminAction({actorId:userId,action:"examen.written.created",resourceType:"quiz",resourceId:data,details:{}});
  redirect(RACINE+"/"+data);
}

const dateAbidjan = (date:string) => {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(date)) return null;
  const t=new Date(date+":00Z");
  return Number.isFinite(t.getTime()) && t.toISOString().slice(0,16)===date ? t.toISOString() : null;
};

export async function lancerRedige(form:FormData):Promise<void> {
  const {userId}=await requireAdminPermission("content:manage");
  const id=champ(form,"id");
  if(!UUID.test(id)) erreur(RACINE,"Examen inconnu.");
  const ouvre=dateAbidjan(champ(form,"ouvre")), ferme=dateAbidjan(champ(form,"ferme")), communique=champ(form,"communique");
  if(!ouvre || !ferme || citeLecon(communique)) erreur(RACINE+"/"+id,"Vérifiez les dates et le communiqué.");
  const {data,error}=await createAdminClient().rpc("examen_redige_lancer",{p_quiz:id,p_ouvre:ouvre,p_ferme:ferme,p_communique:communique});
  if(error || data!==true) erreur(RACINE+"/"+id,"L’examen n’a pas été annoncé. La fenêtre doit inclure toute la durée de composition.");
  await logAdminAction({actorId:userId,action:"examen.written.launched",resourceType:"quiz",resourceId:id,details:{ouvre,ferme}});
  revalidatePath("/eleve/examens");
  redirect(RACINE+"/"+id);
}

export async function noterRedige(form:FormData):Promise<void> {
  const {userId}=await requireAdminPermission("content:manage");
  await requireAdminPermission("users:read");
  const id=champ(form,"id"), copie=champ(form,"copie"), saisie=champ(form,"note").replace(",",".");
  if(!UUID.test(id) || !UUID.test(copie)) erreur(RACINE,"Copie inconnue.");
  const retour=RACINE+"/"+id;
  if(!/^\d{1,2}(?:\.\d{1,2})?$/.test(saisie) || Number(saisie)>20) erreur(retour,"Saisissez une note entre 0 et 20.");
  const admin=createAdminClient();
  const {data:appartient}=await admin.from("examens_rediges_copies").select("id").eq("id",copie).eq("quiz_id",id).maybeSingle();
  if (!appartient) erreur(retour,"Copie inconnue dans cet examen.");
  const {data,error}=await admin.rpc("examen_redige_noter",{p_id:copie,p_note:Number(saisie)});
  if(error || !data) erreur(retour,"La note ne peut pas être enregistrée. Vérifiez la fermeture de l’épreuve et la copie.");
  await logAdminAction({actorId:userId,action:"examen.written.graded",resourceType:"quiz",resourceId:id,details:{copie}});
  revalidatePath(retour);
  redirect(retour);
}
