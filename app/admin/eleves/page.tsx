import Link from "next/link";
import { requireAdminPermission } from "@/lib/admin-access";
import { specialDesEleves } from "@/lib/special-suivi";
import { createAdminClient } from "@/lib/supabase/admin";

const PAR_PAGE = 25;
const FORMULES: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };

export default async function ElevesParClasse({
  searchParams,
}: {
  searchParams: Promise<{ classe?: string; page?: string }>;
}) {
  await requireAdminPermission("users:read");
  const { classe, page } = await searchParams;
  const admin = createAdminClient();
  const { data: niveaux, error: erreurNiveaux } = await admin.from("levels").select("id,name").order("id");
  const niveau = niveaux?.find((n) => String(n.id) === classe);
  const sansClasse = classe === "sans-classe";
  const choixValide = Boolean(niveau) || sansClasse;
  const nPage = page && /^[1-9]\d{0,4}$/.test(page) ? Number(page) : 1;

  let inscrits: { id: string; full_name: string | null }[] = [];
  let total = 0;
  let erreurListe = false;
  if (choixValide && !erreurNiveaux) {
    let requete = admin.from("profiles").select("id,full_name", { count: "exact" }).eq("role", "student");
    requete = sansClasse ? requete.is("level_id", null) : requete.eq("level_id", niveau!.id);
    const debut = (nPage - 1) * PAR_PAGE;
    const resultat = await requete.order("full_name").order("id").range(debut, debut + PAR_PAGE - 1);
    inscrits = resultat.data ?? [];
    total = resultat.count ?? 0;
    erreurListe = Boolean(resultat.error);
  }
  const [formules, speciales] = await Promise.all([
    Promise.all(inscrits.map((e) => admin.rpc("current_tier", { p_user: e.id }))),
    specialDesEleves(inscrits.map((e) => e.id)),
  ]);
  const lien = (p: number) => ({ pathname: "/admin/eleves", query: { classe, page: p } });

  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <Link href="/admin/utilisateurs" className="text-sm text-emerald-800 underline">Tous les utilisateurs</Link>
      <h1 className="my-4 font-display text-3xl font-bold">Élèves par classe</h1>
      {erreurNiveaux ? <p role="alert">Impossible de charger les classes.</p> : null}
      <form className="mb-6 flex flex-wrap items-end gap-3">
        <label className="grid flex-1 gap-1 text-sm font-semibold">
          Classe ou série
          <select name="classe" defaultValue={choixValide ? classe : ""} required className="min-h-11 rounded border bg-white px-3">
            <option value="">Choisir une classe</option>
            {niveaux?.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            <option value="sans-classe">Élèves sans classe attribuée</option>
          </select>
        </label>
        <button className="min-h-11 rounded bg-emerald-800 px-4 font-semibold text-white">Afficher la liste</button>
      </form>
      {choixValide && !erreurNiveaux ? <>
        <h2 className="mb-3 text-lg font-bold">{niveau?.name ?? "Sans classe attribuée"}</h2>
        {erreurListe ? <p role="alert">Impossible de charger cette page de la liste.</p> : <>
          <p className="mb-2 text-sm text-slate-600">{total} élève{total !== 1 ? "s" : ""} inscrit{total !== 1 ? "s" : ""}.</p>
          {inscrits.length ? <table className="w-full overflow-hidden rounded-lg bg-white text-sm">
            <thead><tr className="text-left"><th scope="col" className="p-3">Élève</th><th scope="col" className="p-3">Formule actuelle</th></tr></thead>
            <tbody>
              {inscrits.map((e, i) => {
                const etat = formules[i];
                const formule = !etat.error && typeof etat.data === "string" ? FORMULES[etat.data] : undefined;
                const special = speciales.get(e.id)?.some((m) => m.actif);
                const texte = !formule ? "Non disponible" : special ? (formule === "Gratuit" ? "LEI Spécial" : formule + " + LEI Spécial") : formule;
                return <tr key={e.id} className="border-t">
                  <th scope="row" className="break-words p-3 text-left font-medium">{e.full_name?.trim() || "Nom non renseigné"}</th>
                  <td className="p-3">{texte}</td>
                </tr>;
              })}
            </tbody>
          </table> : <p>{total ? "Cette page n’existe pas." : "Aucun élève dans cette classe."}</p>}
          {nPage > 1 || total > nPage * PAR_PAGE ? <nav aria-label="Pages de la classe" className="mt-4 flex flex-wrap items-center gap-4">
            {nPage > 1 ? <Link className="py-3 underline" href={lien(nPage - 1)}>Page précédente</Link> : null}
            <span className="text-sm">Page {nPage}</span>
            {total > nPage * PAR_PAGE ? <Link className="py-3 underline" href={lien(nPage + 1)}>Page suivante</Link> : null}
          </nav> : null}
        </>}
      </> : <p>Sélectionne une classe. Les élèves gratuits et payants s’affichent dans la même liste.</p>}
    </main>
  );
}
