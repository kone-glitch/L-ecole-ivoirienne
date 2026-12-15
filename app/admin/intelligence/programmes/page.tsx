import Link from "next/link";
import { ArrowLeft, BookOpenCheck, RefreshCw } from "lucide-react";
import BoutonConfirme from "@/app/BoutonConfirme";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { importerProgrammes, suspendreProgramme, validerProgramme } from "./actions";
import "../intelligence.css";

export const dynamic = "force-dynamic";

type Groupe = {
  level_id: number;
  subject_id: number;
  classe: string;
  matiere: string;
  valides: number;
  proposees: number;
  empreinte: string | null;
  lecons: { titre: string; mots: string[]; source: string; statut: "nouvelle" | "modifiee" | "retiree" | "identique" }[];
};

const STATUTS = { nouvelle: "Nouvelle", modifiee: "Modifiée", retiree: "Absente de Clair", identique: "Validée" };

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await requirePrincipalAdmin();
  const { erreur, ok } = await searchParams;
  const { data, error } = await createAdminClient().rpc("ai_programme_state");
  const groupes = (data ?? []) as Groupe[];

  return (
    <div className="tdb">
      <div className="tdb-entete">
        <div>
          <p className="admin-eyebrow">LEI INTELLIGENCE</p>
          <h2>Programmes officiels</h2>
          <p>Les leçons publiées sur Clair, à valider avant que les tuteurs LEI puissent les enseigner.</p>
        </div>
      </div>
      <Link href="/admin/intelligence" className="inline-flex items-center gap-2 self-start text-sm font-semibold underline">
        <ArrowLeft size={16} aria-hidden="true" /> Retour à LEI Intelligence
      </Link>
      {erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <div className="tdb-panneau">
        <h3><RefreshCw size={18} aria-hidden="true" /> Lire les programmes sur Clair</h3>
        <p className="tdb-vide">
          Cette lecture prépare des propositions. Le programme déjà validé ne change pas tant que tu n’as pas cliqué sur
          « Valider ».
        </p>
        <form action={importerProgrammes}>
          <button className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
            Lire Clair maintenant
          </button>
        </form>
      </div>

      {error ? (
        <p className="tdb-vide">La base de données des programmes n’est pas encore installée ou ne répond pas.</p>
      ) : groupes.length === 0 ? (
        <p className="tdb-vide">Aucun programme pour le moment.</p>
      ) : null}

      {groupes.map((g) => {
        const nombre = (s: string) => g.lecons.filter((l) => l.statut === s).length;
        const changements = g.proposees ? nombre("nouvelle") + nombre("modifiee") + nombre("retiree") : 0;
        const champs = (
          <>
            <input type="hidden" name="level_id" value={g.level_id} />
            <input type="hidden" name="subject_id" value={g.subject_id} />
          </>
        );
        return (
          <section key={`${g.level_id}-${g.subject_id}`} className="tdb-panneau">
            <h3><BookOpenCheck size={18} aria-hidden="true" /> {g.classe} · {g.matiere}</h3>
            <p className="lei-etats">
              <span className={`lei-etat ${g.valides ? "is-actif" : ""}`}>{g.valides} leçon(s) validée(s)</span>
              {g.proposees === 0 && <span className="lei-etat">Absent de la dernière lecture de Clair</span>}
              {changements > 0 && (
                <span className="lei-etat">
                  À vérifier : {nombre("nouvelle")} nouvelle(s), {nombre("modifiee")} modifiée(s), {nombre("retiree")} retirée(s)
                </span>
              )}
            </p>
            <details>
              <summary className="cursor-pointer text-sm font-semibold">Voir les {g.lecons.length} leçon(s)</summary>
              <ol className="lei-lecons">
                {g.lecons.map((l) => (
                  <li key={`${l.statut}-${l.titre}`}>
                    <strong>{l.titre}</strong> <span className="lei-etat">{STATUTS[l.statut]}</span>
                    <p className="tdb-carte-aide">
                      {l.mots.length ? `Mots-clés : ${l.mots.join(", ")}` : "Aucun mot-clé"} ·{" "}
                      <a href={l.source} target="_blank" rel="noopener noreferrer" className="underline">
                        Source : {l.source.split("/")[2]}
                      </a>
                    </p>
                  </li>
                ))}
              </ol>
            </details>
            <div className="flex flex-wrap gap-2">
              {changements > 0 && (
                <form action={validerProgramme}>
                  {champs}
                  <input type="hidden" name="empreinte" value={g.empreinte ?? ""} />
                  <BoutonConfirme
                    message={`As-tu comparé ces leçons avec le programme officiel ? Valider ${g.matiere}, ${g.classe}.`}
                    className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700"
                  >
                    Valider {g.matiere}<span className="sr-only">, {g.classe}</span>
                  </BoutonConfirme>
                </form>
              )}
              {g.valides > 0 && (
                <form action={suspendreProgramme}>
                  {champs}
                  <BoutonConfirme
                    message={`Suspendre ${g.matiere}, ${g.classe} ? Les tuteurs LEI ne répondront plus sur ces leçons.`}
                    className="rounded-lg border border-red-700 px-4 py-2 font-semibold text-red-700"
                  >
                    Suspendre<span className="sr-only"> {g.matiere}, {g.classe}</span>
                  </BoutonConfirme>
                </form>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
