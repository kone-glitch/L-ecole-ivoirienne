import Link from "next/link";
import { requireAdminPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { creerRedige } from "./actions";

export const dynamic="force-dynamic";

export default async function Page({searchParams}:{searchParams:Promise<{erreur?:string}>}) {
  await requireAdminPermission("content:manage");
  const {erreur}=await searchParams;
  const admin=createAdminClient();
  const [{data:classes},{data:matieres},{data:examens}]=await Promise.all([
    admin.from("levels").select("id,name").order("id"),
    admin.from("subjects").select("id,name").order("name"),
    admin.from("examens_rediges").select("quiz_id,quiz(title,published,ouvre_le)").limit(300),
  ]);
  return <main className="mx-auto max-w-3xl space-y-6 p-6">
    <Link href="/admin/quiz">Retour aux évaluations</Link>
    <h1 className="text-2xl font-bold">Examens blancs rédigés</h1>
    <p>Un vrai sujet sur 20, sans QCM. L’élève rédige sur le site et l’enseignant saisit la note après la fermeture.</p>
    {erreur?<p role="alert">{erreur}</p>:null}
    <form action={creerRedige} className="grid gap-3">
      <label>Titre affiché aux élèves <input name="titre" required minLength={3} maxLength={120} className="block w-full rounded border p-2"/></label>
      <label>Classe <select name="classe" required className="rounded border p-2">{classes?.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Matière <select name="matiere" required className="rounded border p-2">{matieres?.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label>Durée (minutes) <input name="duree" type="number" min={5} max={720} required defaultValue={90} className="rounded border p-2"/></label>
      <label>Offre actuelle <select name="offre" required className="rounded border p-2"><option value="standard">Standard</option><option value="premium">Premium</option></select></label>
      <label>Énoncé complet (120 à 20 000 caractères) <textarea name="sujet" minLength={120} maxLength={20000} rows={16} required className="block w-full rounded border p-2"/></label>
      <button type="submit" className="rounded bg-emerald-800 px-4 py-2 text-white">Créer le brouillon</button>
    </form>
    <h2>Épreuves rédigées</h2>
    <ul>{examens?.map((e)=>{
      const q=[e.quiz].flat()[0] as {title?:string;published?:boolean;ouvre_le?:string}|undefined;
      return <li key={e.quiz_id}><Link href={"/admin/quiz/redige/"+e.quiz_id}>{q?.title ?? "Examen"} · {q?.published ? "Annoncé" : "Brouillon"}</Link></li>;
    })}</ul>
  </main>;
}
