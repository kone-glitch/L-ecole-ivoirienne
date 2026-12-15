import { requireAdminPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import Link from "next/link";
import { ajouterFiche, basculerFiche, supprimerFiche } from "./actions";

const GENRES: Record<string, string> = {
  cours: "Cours",
  methode: "Méthode",
  formule: "Formule",
  exercice: "Exercice corrigé",
  erreurs: "Erreurs fréquentes",
  programme: "Programme / repères",
  consignes: "Consignes pour la classe",
};

const OFFRES: Record<string, string> = {
  gratuit: "Gratuit",
  standard: "Standard",
  premium: "Premium",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  const { erreur, ok } = await searchParams;
  const acces = await requireAdminPermission("knowledge:manage");
  const supabase = createAdminClient();

  const { data: niveaux } = await supabase.from("levels").select("id, name").order("id");
  const { data: matieres } = await supabase.from("subjects").select("id, name").order("name");
  const { data: fiches } = await supabase
    .from("ai_knowledge")
    .select("id, title, kind, chapter, level_id, concours_id, subject_id, access_tier, active")
    .order("created_at", { ascending: false });

  const { data: concours } = await supabase.from("concours").select("id, nom");
  const nomZone = (f: { level_id: number | null; concours_id: number | null }) =>
    f.concours_id
      ? `Concours : ${concours?.find((c) => c.id === f.concours_id)?.nom ?? ""}`
      : (niveaux?.find((n) => n.id === f.level_id)?.name ?? "");
  const nomMatiere = (id: number | null) => matieres?.find((m) => m.id === id)?.name ?? "";

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6"><h1 className="font-display text-3xl font-bold leading-tight">Connaissances de l'IA</h1></header>

      <p className="mb-6 rounded-lg border bg-white p-4 text-sm text-slate-700">
        Ces fiches sont réservées au tuteur. Leur offre détermine quels élèves peuvent les utiliser :
        Gratuit voit les fiches gratuites, Standard voit Gratuit et Standard, et Premium voit les trois.
        Écris une fiche par chapitre ou exercice et ajoute les mots employés par les élèves.
      </p>

      {acces.isPrincipal && (
        <p className="mb-6">
          <Link href="/admin/connaissances/clair" className="inline-block rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
            Importer et valider les cours de Clair
          </Link>
        </p>
      )}

      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold">Ajouter une fiche</h2>
        <form action={ajouterFiche} className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2">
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
          <select name="kind" defaultValue="cours" className="rounded border p-3">
            {Object.entries(GENRES).map(([valeur, nom]) => (
              <option key={valeur} value={valeur}>{nom}</option>
            ))}
          </select>
          <select name="access_tier" defaultValue="gratuit" className="rounded border p-3">
            {Object.entries(OFFRES).map(([valeur, nom]) => (
              <option key={valeur} value={valeur}>{`Accès : ${nom}`}</option>
            ))}
          </select>
          <input name="chapter" placeholder="Chapitre (comme dans le programme)" className="rounded border p-3" />
          <input name="title" placeholder="Titre (ex : Forme canonique d'un trinôme)" required className="rounded border p-3 sm:col-span-2" />
          <input name="keywords" placeholder="Mots-clés séparés par des espaces (ex : trinôme second degré parabole sommet alpha beta)" className="rounded border p-3 sm:col-span-2" />
          <textarea name="body" rows={14} required placeholder="Texte de la fiche : règle, méthode, exemple résolu, erreurs fréquentes, exercice corrigé. 12 000 caractères maximum." className="rounded border p-3 sm:col-span-2" />
          <input name="source" defaultValue="L’École Ivoirienne" placeholder="Source / auteur (droits)" className="rounded border p-3 sm:col-span-2" />
          <button className="rounded-lg bg-emerald-600 p-3 font-semibold text-white hover:bg-emerald-700 sm:col-span-2">
            Ajouter la fiche
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Fiches ({fiches?.length ?? 0})</h2>
        {fiches && fiches.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {fiches.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 rounded-lg border bg-white p-4">
                <div>
                  <p className="font-medium">{f.title}</p>
                  <p className="text-sm text-slate-600">
                    {GENRES[f.kind] ?? f.kind} · {nomZone(f)}
                    {` · ${OFFRES[f.access_tier] ?? f.access_tier}`}
                    {f.subject_id ? ` · ${nomMatiere(f.subject_id)}` : ""}
                    {f.chapter ? ` · ${f.chapter}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <form action={basculerFiche}>
                    <input type="hidden" name="id" value={f.id} />
                    <input type="hidden" name="actif" value={String(f.active)} />
                    <button className={`rounded px-3 py-1 text-sm font-semibold ${f.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {f.active ? "Active" : "Désactivée"}
                    </button>
                  </form>
                  <form action={supprimerFiche}>
                    <input type="hidden" name="id" value={f.id} />
                    <button className="rounded px-3 py-1 text-sm text-red-600 hover:bg-red-50">Supprimer</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-600">Aucune fiche pour l'instant.</p>
        )}
      </section>
    </main>
  );
}
