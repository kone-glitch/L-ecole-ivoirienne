import { Star } from "lucide-react";
import { obtenirResumeAvis } from "@/lib/avis-dashboard";
import NoterEtoiles from "./NoterEtoiles";

/** Moyenne réelle des notes reçues, et étoiles pour noter. Sans aucune note, seule l'invitation s'affiche. */
export default async function AvisDashboardSummary() {
  const resume = await obtenirResumeAvis();
  const moyenne = resume.visible ? resume.totalEtoiles / resume.nombreAvis : 0;
  return (
    <aside className="verre-orange mb-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-4 py-3" aria-label="Notes de la plateforme">
      <div>
        {resume.visible ? (
          <p className="m-0 flex items-center gap-2 font-semibold text-slate-800">
            <Star size={20} fill="currentColor" className="shrink-0 text-amber-500" aria-hidden="true" />
            {moyenne.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} sur 5
            <span className="font-normal text-slate-700">
              ({resume.nombreAvis.toLocaleString("fr-FR")} note{resume.nombreAvis > 1 ? "s" : ""})
            </span>
          </p>
        ) : null}
        <p className="m-0 text-sm text-slate-700">Donne une note si tu veux. C’est facultatif.</p>
      </div>
      <NoterEtoiles />
    </aside>
  );
}
