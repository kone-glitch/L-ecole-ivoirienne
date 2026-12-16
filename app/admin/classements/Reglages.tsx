import { premiers, type Classement } from "@/lib/classement";
import type { ReglagesClassement } from "@/lib/classe-examens";
import { dateLisible } from "@/lib/examens";
import { createAdminClient } from "@/lib/supabase/admin";
import { changerVisibilite, cloturerPeriode, enregistrerReglages } from "./actions";

const nomOffre = (o: string) => (o === "premium" ? "Premium" : "Standard");

export default async function Reglages({ reglages: r, general }: { reglages: ReglagesClassement; general: Classement }) {
  const { data: donnees } = await createAdminClient()
    .from("classement_recompenses")
    .select("id, offre, jours, fin, profiles(full_name)")
    .order("id", { ascending: false })
    .limit(10);
  const gagnants = r.recompense_active ? premiers(general, r.min_epreuves) : [];
  const montre = [gagnants.map((g) => g.eleveId).sort().join(","), r.recompense_active, r.recompense_offre, r.recompense_jours].join("|");
  const champ = "rounded border p-3 font-normal";
  const bouton = "rounded bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60";
  return (
    <>
      <section className="mb-6 rounded-lg border bg-white p-4">
        <h2 className="text-lg font-semibold">Ce que les élèves voient</h2>
        <p className="my-2 text-sm text-slate-600">
          {r.public
            ? "Classement public : les élèves voient qui est premier, deuxième, troisième… Les noms sont raccourcis (« KONE A. »)."
            : "Classement masqué : chaque élève voit seulement son propre rang."}
        </p>
        <form action={changerVisibilite}>
          <input type="hidden" name="public" value={r.public ? "non" : "oui"} />
          <button className={bouton}>{r.public ? "Masquer le classement" : "Rendre le classement public"}</button>
        </form>
      </section>

      <section className="mb-6 rounded-lg border bg-white p-4">
        <h2 className="mb-3 text-lg font-semibold">Moyenne et récompense</h2>
        <form action={enregistrerReglages} className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">
            Coefficient des quiz
            <input type="number" name="coef_quiz" min={0} max={10} required defaultValue={r.coef_quiz} className={champ} />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Coefficient des examens
            <input type="number" name="coef_examen" min={0} max={10} required defaultValue={r.coef_examen} className={champ} />
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
            <input type="checkbox" name="active" defaultChecked={r.recompense_active} className="h-5 w-5 shrink-0" />
            Proposer une récompense au premier de toute la plateforme (facultatif)
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Abonnement offert
            <select name="offre" defaultValue={r.recompense_offre} className={champ}>
              <option value="premium">Premium</option>
              <option value="standard">Standard</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Durée en jours
            <input type="number" name="jours" min={1} max={90} required defaultValue={r.recompense_jours} className={champ} />
          </label>
          <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
            Nombre minimum d’épreuves pour gagner
            <input type="number" name="min_epreuves" min={1} max={50} required defaultValue={r.min_epreuves} className={champ} />
            <span className="font-normal text-slate-600">Pour qu’un élève ne gagne pas avec un seul quiz réussi.</span>
          </label>
          <button className={`${bouton} sm:col-span-2`}>Enregistrer les réglages</button>
        </form>
      </section>

      <section className="mb-10 rounded-lg border bg-white p-4">
        <h2 className="text-lg font-semibold">Terminer la période</h2>
        <p className="my-2 text-sm text-slate-600">
          {!r.recompense_active
            ? "La récompense est désactivée : personne ne reçoit d’abonnement."
            : gagnants.length
              ? `${gagnants.map((g) => `${g.nom} (${g.classe}, ${g.moyenne.toLocaleString("fr-FR")}/20)`).join(", ")} : ${r.recompense_jours} jour(s) de ${nomOffre(r.recompense_offre)}${gagnants.length > 1 ? " chacun, car ils sont ex æquo" : ""}.`
              : `Aucun élève n’a encore fait ${r.min_epreuves} épreuve(s).`}{" "}
          Le classement général repart ensuite de zéro. Les notes restent enregistrées.
        </p>
        <form action={cloturerPeriode} className="grid justify-items-start gap-3">
          <input type="hidden" name="debut" value={r.periode_debut} />
          <input type="hidden" name="montre" value={montre} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" required className="h-5 w-5 shrink-0" /> J’ai vérifié le classement
          </label>
          <div className="flex flex-wrap gap-2">
            {gagnants.length ? (
              <button name="donner" value="oui" className={bouton}>Donner la récompense et recommencer</button>
            ) : null}
            <button name="donner" value="non" className="rounded bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
              Recommencer sans récompense
            </button>
          </div>
        </form>
        {donnees?.length ? (
          <div className="mt-4 text-sm">
            <p className="font-semibold">Récompenses données</p>
            <ul className="mt-1 list-disc pl-5">
              {donnees.map((d) => (
                <li key={d.id}>
                  {([d.profiles].flat()[0] as { full_name?: string } | undefined)?.full_name ?? "Élève"} : {d.jours} jour(s) de{" "}
                  {nomOffre(d.offre)}, jusqu’au {dateLisible(d.fin)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </>
  );
}
