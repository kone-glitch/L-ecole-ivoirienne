import { requireAdminPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import ChoixClasseMatiere from "../ChoixClasseMatiere";
import { envoyerMessage } from "./actions";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const [{ ok, erreur }] = await Promise.all([searchParams, requireAdminPermission("users:manage")]);
  const admin = createAdminClient();
  const [{ data: niveaux }, { data: matieres }, { data: liens }] = await Promise.all([
    admin.from("levels").select("id, name, code").order("position").order("name"),
    admin.from("subjects").select("id, name, slug").order("name"),
    admin.from("level_subjects").select("level_id, subject_id"),
  ]);
  const champ = "rounded border p-3 font-normal";
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6">
        <h1 className="font-display text-3xl font-bold leading-tight">Messages</h1>
        <p className="mt-1 text-slate-600">
          Votre message arrive dans la boîte de messages de chaque compte choisi. Les examens, les résultats et les nouveaux quiz sont
          annoncés tout seuls.
        </p>
      </header>
      {erreur ? <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p> : null}
      {ok ? <p role="status" className="mb-4 rounded bg-emerald-50 p-3 text-emerald-800">{ok}</p> : null}
      <form action={envoyerMessage} className="grid gap-4 rounded-lg border bg-white p-4 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-semibold">
          Pour
          <select name="public" defaultValue="tous" className={champ}>
            <option value="tous">Élèves et parents</option>
            <option value="eleves">Élèves seulement</option>
            <option value="parents">Parents seulement</option>
          </select>
        </label>
        <ChoixClasseMatiere
          niveaux={niveaux ?? []}
          matieres={matieres ?? []}
          liens={liens ?? []}
          champs={["niveau", "matiere"]}
          vides={["Toutes", "Toutes"]}
          niveauRequis={false}
          etiquette="grid gap-1 text-sm font-semibold"
          select={champ}
        />
        <p className="text-sm text-slate-600 sm:col-span-3">Avec une matière, seuls les abonnés qui la suivent reçoivent le message.</p>
        <label className="grid gap-1 text-sm font-semibold sm:col-span-3">
          Titre
          <input name="titre" required minLength={3} maxLength={120} className={champ} />
        </label>
        <label className="grid gap-1 text-sm font-semibold sm:col-span-3">
          Message
          <textarea name="texte" required minLength={3} maxLength={2000} rows={6} className={champ} />
        </label>
        <button className="justify-self-start rounded bg-emerald-600 px-4 py-3 font-semibold text-white sm:col-span-3">Envoyer le message</button>
      </form>
    </main>
  );
}
