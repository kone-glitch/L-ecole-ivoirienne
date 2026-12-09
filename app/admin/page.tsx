import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ajouterContenu, basculerPublication, supprimerContenu } from "./actions";

const mo = (octets: number) => (octets / 1048576).toFixed(1);

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  const { erreur, ok } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "admin") redirect("/parent");

  const { data: niveaux } = await supabase
    .from("levels")
    .select("id, name")
    .in("exam", ["BEPC", "BAC"])
    .order("name");
  const { data: matieres } = await supabase.from("subjects").select("id, name").order("name");
  const { data: contenus } = await supabase
    .from("resources")
    .select("id, title, type, exam_year, access_tier, published, level_id, subject_id, file_path, file_size")
    .order("created_at", { ascending: false });

  const totalFichiers = (contenus ?? []).reduce((somme, c) => somme + (c.file_size ?? 0), 0);
  const { data: tailleBase } = await supabase.rpc("admin_db_size");

  const nomNiveau = (id: number) => niveaux?.find((n) => n.id === id)?.name ?? "";
  const nomMatiere = (id: number | null) => matieres?.find((m) => m.id === id)?.name ?? "";

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Administration : bibliothèque</h1>
        <div className="flex gap-4"><Link href="/admin/connaissances" className="text-sm font-semibold text-emerald-700 underline">Connaissances IA</Link><Link href="/admin/statistiques" className="text-sm font-semibold text-emerald-700 underline">Statistiques</Link><Link href="/admin/offres" className="text-sm font-semibold text-emerald-700 underline">Offres et prix</Link><Link href="/admin/familles" className="text-sm font-semibold text-emerald-700 underline">Familles</Link><Link href="/admin/utilisateurs" className="text-sm font-semibold text-emerald-700 underline">Utilisateurs</Link><Link href="/admin/conversations" className="text-sm font-semibold text-emerald-700 underline">Conversations</Link><Link href="/parent" className="text-sm text-slate-600 underline">Retour</Link></div>
      </header>

      <div className="mb-6 rounded-lg border bg-white p-4 text-sm text-slate-700">
        <p className="font-semibold">Espace utilisé (plan gratuit)</p>
        <p>
          Base de données : {mo(Number(tailleBase ?? 0))} Mo sur 500 Mo · Fichiers PDF :{" "}
          {mo(totalFichiers)} Mo sur 1024 Mo
        </p>
      </div>

      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold">Ajouter un contenu</h2>
        <form action={ajouterContenu} className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2">
          <input name="title" placeholder="Titre (ex : Annale BEPC 2023 Maths)" required className="rounded border p-3 sm:col-span-2" />
          <select name="type" defaultValue="cours" className="rounded border p-3">
            <option value="cours">Cours</option>
            <option value="exercice">Exercice</option>
            <option value="annale">Annale</option>
            <option value="corrige">Corrigé</option>
            <option value="examen_blanc">Examen blanc</option>
            <option value="fiche">Fiche</option>
            <option value="programme">Programme officiel</option>
          </select>
          <select name="level_id" required defaultValue="" className="rounded border p-3">
            <option value="" disabled>Niveau / série</option>
            {niveaux?.map((n) => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))}
          </select>
          <select name="subject_id" defaultValue="" className="rounded border p-3">
            <option value="">Matière (facultatif)</option>
            {matieres?.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <input name="exam_year" type="number" placeholder="Année (annales)" className="rounded border p-3" />
          <select name="access_tier" defaultValue="standard" className="rounded border p-3">
            <option value="gratuit">Accès gratuit</option>
            <option value="standard">Standard</option>
            <option value="premium">Premium</option>
          </select>
          <input name="source" placeholder="Source / auteur (droits)" required className="rounded border p-3" /><textarea name="body" rows={8} placeholder="Texte du cours (facultatif). Titres : ligne commençant par # ou ##. Paragraphes séparés par une ligne vide." className="rounded border p-3 sm:col-span-2" />
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm text-slate-600">Fichier PDF (20 Mo maximum, facultatif)</label>
            <input name="file" type="file" accept="application/pdf" className="w-full rounded border p-3" />
          </div>
          <button className="rounded-lg bg-emerald-600 p-3 font-semibold text-white hover:bg-emerald-700 sm:col-span-2">
            Ajouter
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Contenus ({contenus?.length ?? 0})</h2>
        {contenus && contenus.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {contenus.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 rounded-lg border bg-white p-4">
                <div>
                  <p className="font-medium">{c.title}</p>
                  <p className="text-sm text-slate-600">
                    {c.type} · {nomNiveau(c.level_id)}
                    {c.subject_id ? ` · ${nomMatiere(c.subject_id)}` : ""}
                    {c.exam_year ? ` · ${c.exam_year}` : ""} · {c.access_tier}
                    {c.file_path ? ` · PDF ${mo(c.file_size ?? 0)} Mo` : " · sans fichier"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <form action={basculerPublication}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="publie" value={String(c.published)} />
                    <button className={`rounded px-3 py-1 text-sm font-semibold ${c.published ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {c.published ? "Publié" : "Masqué"}
                    </button>
                  </form>
                  <form action={supprimerContenu}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="rounded px-3 py-1 text-sm text-red-600 hover:bg-red-50">Supprimer</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-600">Aucun contenu pour l'instant.</p>
        )}
      </section>
    </main>
  );
}







