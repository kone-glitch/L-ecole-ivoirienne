import { clairEstPrive } from "@/lib/clair-prive";
import Link from "next/link";
import { ArrowLeft, BookOpenCheck, FileUp, RefreshCw } from "lucide-react";
import BoutonConfirme from "@/app/BoutonConfirme";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { desactiverCours, envoyerCours, lireClair, validerCours } from "./actions";
import ToutCocher from "./ToutCocher";
import "../../intelligence/intelligence.css";

export const dynamic = "force-dynamic";

type Lecon = {
  origine: "clair" | "fichier";
  id: string;
  matiere: string;
  espace: "scolaire" | "concours";
  chapitre: string | null;
  classes: string;
  titre: string;
  genre: string;
  offre: string;
  contenu: string;
  source: string;
  empreinte: string;
  statut: "nouvelle" | "modifiee" | "desactivee" | "identique" | "retiree";
};

const STATUTS = {
  nouvelle: "Nouvelle",
  modifiee: "Modifiée",
  desactivee: "Désactivée",
  identique: "Validée",
  retiree: "Absente de Clair",
};
const GENRES: Record<string, string> = {
  cours: "Cours",
  methode: "Méthode",
  formule: "Formule",
  exercice: "Exercice corrigé",
  erreurs: "Erreurs fréquentes",
};
const OFFRES: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const BOUTON = "rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700";

function Texte({ l }: { l: Lecon }) {
  return (
    <>
      <p className="tdb-carte-aide">
        {l.espace === "concours" ? "Concours : " : ""}{l.classes} · {GENRES[l.genre] ?? l.genre} · {OFFRES[l.offre] ?? l.offre}
        {l.chapitre ? ` · ${l.chapitre}` : ""} · Source : {l.source}
      </p>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          Lire le texte<span className="sr-only"> de {l.titre}</span>
        </summary>
        <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border p-3 text-sm">{l.contenu}</p>
      </details>
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await requirePrincipalAdmin();
  const { erreur, ok } = await searchParams;
  const { data, error } = await createAdminClient().rpc("clair_etat");
  const lecons = (data ?? []) as Lecon[];
  // École et concours ne se mélangent jamais, même pour une matière commune.
  const groupes = [...new Set(lecons.map((l) => `${l.espace}|${l.matiere}`))].sort().reverse();

  return (
    <div className="tdb">
      <div className="tdb-entete">
        <div>
          <p className="admin-eyebrow">CONNAISSANCES IA</p>
          <h2>Cours de Clair</h2>
          <p>Relis chaque leçon avant de la confier au tuteur. Sans ta validation, une leçon n’est jamais copiée ici.</p>
        </div>
      </div>
      <Link href="/admin/connaissances" className="inline-flex items-center gap-2 self-start text-sm font-semibold underline">
        <ArrowLeft size={16} aria-hidden="true" /> Retour aux connaissances
      </Link>
      {erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <div className="tdb-panneau">
        <h3><RefreshCw size={18} aria-hidden="true" /> {clairEstPrive() ? "Cours de Clair privé" : "Cours gratuits publiés sur Clair"}</h3>
        <p className="tdb-vide">
          {clairEstPrive()
            ? "Le tuteur lit déjà Clair selon la classe et l’offre de l’élève. Ici, tu relis les leçons et tu les valides : elles passent alors en premier."
            : "Lit le fichier cours.json de Clair. Ce site est public : un cours Standard ou Premium y est refusé."}
        </p>
        <form action={lireClair}><button className={BOUTON}>Lire Clair maintenant</button></form>
      </div>

      <div className="tdb-panneau">
        <h3><FileUp size={18} aria-hidden="true" /> Cours envoyés par fichier</h3>
        <p className="tdb-vide">
          Pour les contenus Standard et Premium, qui ne doivent pas être publics. Un nouvel envoi remplace les leçons en
          attente du fichier précédent, sans toucher à celles déjà validées.
        </p>
        <form action={envoyerCours} className="flex flex-wrap items-center gap-3">
          <input type="file" name="fichier" accept=".json,application/json" required aria-label="Fichier de cours" className="max-w-full rounded border p-2 text-sm" />
          <button className={BOUTON}>Envoyer le fichier</button>
        </form>
      </div>

      {error ? (
        <p className="tdb-vide">La base des cours n’est pas encore installée ou ne répond pas.</p>
      ) : lecons.length === 0 ? (
        <p className="tdb-vide">Aucune leçon lue pour le moment.</p>
      ) : null}

      {groupes.map((cle) => {
        const [espace, nom] = cle.split("|");
        const matiere = `${espace === "concours" ? "Concours" : "École"} · ${nom}`;
        const groupe = lecons.filter((l) => `${l.espace}|${l.matiere}` === cle);
        const attente = groupe.filter((l) => ["nouvelle", "modifiee", "desactivee"].includes(l.statut));
        const autres = groupe.filter((l) => !attente.includes(l));
        return (
          <section key={cle} className="tdb-panneau">
            <h3><BookOpenCheck size={18} aria-hidden="true" /> {matiere}</h3>
            <p className="lei-etats">
              <span className="lei-etat">{attente.length} leçon(s) à valider</span>
              <span className="lei-etat is-actif">{groupe.filter((l) => l.statut === "identique").length} validée(s)</span>
            </p>
            {attente.length > 0 && (
              <form action={validerCours} className="flex flex-col gap-3">
                <ul className="flex flex-col gap-4">
                  {attente.map((l) => (
                    <li key={`${l.origine}-${l.id}`}>
                      <label className="flex items-start gap-3">
                        <input type="checkbox" name="lecon" value={`${l.origine}|${l.id}|${l.empreinte}`} className="mt-1 h-5 w-5 shrink-0" />
                        <span><strong>{l.titre}</strong> <span className="lei-etat">{STATUTS[l.statut]}</span></span>
                      </label>
                      <div className="pl-8"><Texte l={l} /></div>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <ToutCocher matiere={matiere} />
                  <BoutonConfirme message={`As-tu relu les leçons cochées en ${matiere} ? Le tuteur les utilisera tout de suite.`} className={BOUTON}>
                    Valider les leçons cochées<span className="sr-only"> en {matiere}</span>
                  </BoutonConfirme>
                </div>
              </form>
            )}
            {autres.length > 0 && (
              <details open={attente.length === 0}>
                <summary className="cursor-pointer text-sm font-semibold">Voir les {autres.length} leçon(s) utilisée(s) par le tuteur</summary>
                <ul className="mt-3 flex flex-col gap-4">
                  {autres.map((l) => (
                    <li key={`${l.origine}-${l.id}`}>
                      <p><strong>{l.titre}</strong> <span className="lei-etat">{STATUTS[l.statut]}</span></p>
                      <Texte l={l} />
                      <form action={desactiverCours} className="mt-2">
                        <input type="hidden" name="origine" value={l.origine} />
                        <input type="hidden" name="id" value={l.id} />
                        <BoutonConfirme message={`Désactiver « ${l.titre} » ? Le tuteur ne l'utilisera plus.`} className="rounded-lg border border-red-700 px-3 py-1 text-sm font-semibold text-red-700">
                          Désactiver<span className="sr-only"> {l.titre}</span>
                        </BoutonConfirme>
                      </form>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}
