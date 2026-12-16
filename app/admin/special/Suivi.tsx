import Link from "next/link";
import { NOMS_NIVEAUX, type Niveau } from "@/lib/special-regles";
import { createAdminClient } from "@/lib/supabase/admin";

type Ligne = { id: number; nom: string };
const jour = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function compter(table: "resources" | "quiz", matieres: Ligne[], filtre?: "quiz" | "examen") {
  const admin = createAdminClient();
  return Promise.all(matieres.map(async (m) => {
    let q = admin.from(table).select("id", { count: "exact", head: true }).eq("published", true).eq("subject_id", m.id);
    if (filtre) q = filtre === "quiz" ? q.is("duree_minutes", null) : q.not("duree_minutes", "is", null);
    const { count, error } = await q;
    return error ? null : (count ?? 0);
  }));
}

/** Les élèves et les contenus de LEI Spécial, avec un lien vers chaque page de réglage. Les contenus sont ceux du site : une seule saisie. */
export default async function Suivi({ matieres, classes }: { matieres: Ligne[]; classes: Ligne[] }) {
  const admin = createAdminClient();
  const maintenant = new Date().toISOString();
  const [{ data: abonnements, error }, fiches, quiz, examens] = await Promise.all([
    admin.from("special_abonnements").select("client_id, level_id, subject_id, niveau, fin")
      .eq("parcours", "scolaire").is("annule_le", null).lte("debut", maintenant).gt("fin", maintenant).order("fin").limit(1000),
    compter("resources", matieres), compter("quiz", matieres, "quiz"), compter("quiz", matieres, "examen"),
  ]);
  const ids = [...new Set((abonnements ?? []).map((a) => a.client_id as string))];
  const { data: profils } = ids.length ? await admin.from("profiles").select("id, full_name, level_id").in("id", ids.slice(0, 200)) : { data: [] };
  const inscrits = (id: number) => new Set((abonnements ?? []).filter((a) => a.subject_id === id).map((a) => a.client_id)).size;
  const nomMatiere = (id: number) => matieres.find((m) => m.id === id)?.nom ?? "?";

  return (
    <>
      <section className="tdb-panneau">
        <h3>Matières, contenus et élèves</h3>
        <p className="tdb-note">Les contenus sont les mêmes que pour l’offre générale : vous les ajoutez une seule fois. Touchez un nombre pour les régler.</p>
        <div className="overflow-x-auto">
          <table className="mt-3 w-full !min-w-0 text-left text-sm">
            <thead><tr>{["Matière", "Élèves", "Documents", "Quiz", "Examens"].map((t) => <th key={t} scope="col" className="!px-2 !py-3">{t}</th>)}</tr></thead>
            <tbody>
              {matieres.map((m, i) => (
                <tr key={m.id} className="border-t">
                  <td className="!px-2 !py-3 font-medium">{m.nom}</td>
                  <td className="!px-2 !py-3">{error ? "–" : inscrits(m.id)}</td>
                  <td className="!px-2 !py-3"><Link className="underline" aria-label={`Documents de ${m.nom}`} href={`/admin/bibliotheque?matiere=${m.id}`}>{fiches[i] ?? "–"}</Link></td>
                  <td className="!px-2 !py-3"><Link className="underline" aria-label={`Quiz de ${m.nom}`} href={`/admin/quiz?matiere=${m.id}`}>{quiz[i] ?? "–"}</Link></td>
                  <td className="!px-2 !py-3"><Link className="underline" aria-label={`Examens de ${m.nom}`} href={`/admin/quiz?matiere=${m.id}`}>{examens[i] ?? "–"}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 flex flex-wrap gap-4 text-sm">
          <Link href="/admin/classes" className="underline">Classes et matières</Link>
          <Link href="/admin/classements" className="underline">Notes et classements</Link>
          <Link href="/admin/intelligence" className="underline">Mission du tuteur</Link>
          <Link href="/admin/messages" className="underline">Messages</Link>
        </p>
      </section>

      <section className="tdb-panneau">
        <h3>Élèves LEI Spécial</h3>
        {error ? <p role="alert" className="site-settings-error">La liste n’a pas pu être chargée. Rechargez la page.</p>
          : !ids.length ? <p className="tdb-vide">Aucun élève n’a de matière active.</p>
            : (profils ?? []).map((p) => (
              <div key={p.id} className="mt-2 flex flex-wrap items-center gap-3 border-t pt-2 text-sm">
                <span className="flex-1">
                  <strong>{p.full_name ?? "Élève"}</strong> · {classes.find((c) => c.id === p.level_id)?.nom ?? "classe inconnue"}<br />
                  {(abonnements ?? []).filter((a) => a.client_id === p.id).map((a) => `${nomMatiere(a.subject_id)} ${NOMS_NIVEAUX[a.niveau as Niveau]} (jusqu’au ${jour(a.fin)})`).join(", ")}
                </span>
                {p.level_id ? <Link href={`/admin/classements?classe=${p.level_id}`} className="underline">Notes de la classe</Link> : null}
              </div>
            ))}
        {ids.length > 200 ? <p className="tdb-note">Les 200 premiers élèves sont affichés.</p> : null}
      </section>
    </>
  );
}
