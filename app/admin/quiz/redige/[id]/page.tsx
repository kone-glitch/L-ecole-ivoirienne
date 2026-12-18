import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPermission } from "@/lib/admin-access";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { lancerRedige,noterRedige } from "../actions";

export const dynamic="force-dynamic";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{erreur?:string}>}) {
  const [{id},{erreur},acces]=await Promise.all([params,searchParams,requireAdminPermission("content:manage")]);
  if(!/^[a-f\d-]{36}$/i.test(id)) redirect("/admin/quiz/redige");
  const admin=createAdminClient();
  const [{data:m},{data:q}]=await Promise.all([
    admin.from("examens_rediges").select("sujet").eq("quiz_id",id).maybeSingle(),
    admin.from("quiz").select("title,published,ouvre_le,ferme_le,duree_minutes").eq("id",id).maybeSingle(),
  ]);
  if(!m || !q) redirect("/admin/quiz/redige");
  const clos=q.ferme_le && Date.parse(q.ferme_le)<=Date.now();
  const voirCopies=!!clos && (acces.isPrincipal || hasAdminPermission(acces.permissions,"users:read"));
  const {data:copies}=voirCopies?await admin.from("examens_rediges_copies")
    .select("id,copie,student:profiles(full_name),note:quiz_attempts(score)")
    .eq("quiz_id",id).order("commence_le").limit(300):{data:null};
  return <main className="mx-auto max-w-3xl space-y-6 p-6">
    <Link href="/admin/quiz/redige">Retour aux examens blancs rédigés</Link>
    <h1 className="text-2xl font-bold">{q.title}</h1>
    {erreur?<p role="alert">{erreur}</p>:null}
    <p>{q.duree_minutes} minutes · {q.published?"Annoncé":"Brouillon verrouillé"}</p>
    <details><summary>Relire le sujet</summary><pre className="whitespace-pre-wrap break-words">{m.sujet}</pre></details>
    {!q.published ? <form action={lancerRedige} className="grid gap-3">
      <input type="hidden" name="id" value={id}/>
      <p>Les dates sont à l’heure d’Abidjan. Le sujet reste caché jusqu’à l’ouverture.</p>
      <label>Ouverture <input type="datetime-local" required name="ouvre" className="rounded border p-2"/></label>
      <label>Fermeture <input type="datetime-local" required name="ferme" className="rounded border p-2"/></label>
      <label>Communiqué, sans extrait du sujet <textarea name="communique" maxLength={1500} className="block w-full rounded border p-2"/></label>
      <button type="submit" className="rounded bg-emerald-800 px-4 py-2 text-white">Annoncer l’examen</button>
    </form> : <p>Ouverture : <time>{q.ouvre_le}</time> · Fermeture : <time>{q.ferme_le}</time></p>}
    {voirCopies ? <>
      <h2>Copies à corriger</h2>
      {copies?.filter(c=>c.copie.trim()).map(c=>{
        const eleve=[c.student].flat()[0] as {full_name?:string}|undefined;
        const note=[c.note].flat()[0] as {score?:number}|undefined;
        return <section key={c.id} className="rounded border p-3">
          <details><summary>{eleve?.full_name ?? "Élève"} · {note?.score!=null ? note.score+"/20" : "Non noté"}</summary>
            <pre className="my-3 whitespace-pre-wrap break-words">{c.copie}</pre>
            <form action={noterRedige} className="flex flex-wrap gap-3">
              <input type="hidden" name="id" value={id}/>
              <input type="hidden" name="copie" value={c.id}/>
              <label>Note sur 20 <input type="number" min={0} max={20} step={0.01} required name="note" defaultValue={note?.score} className="rounded border p-2"/></label>
              <button type="submit">Enregistrer la note</button>
            </form>
          </details>
        </section>;
      })}
    </> : <p>Les copies sont consultables après fermeture par les administrateurs habilités.</p>}
  </main>;
}
