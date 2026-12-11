import { Star } from "lucide-react";
import { obtenirResumeAvis } from "@/lib/avis-dashboard";

const nombre = new Intl.NumberFormat("fr-FR");

export default async function AvisDashboardSummary() {
  const resume = await obtenirResumeAvis();
  if (!resume.visible) return null;

  return (
    <aside
      className="verre-orange mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
      aria-label="Total des étoiles données par les visiteurs"
    >
      <Star size={20} fill="currentColor" className="shrink-0 text-amber-500" aria-hidden="true" />
      <p className="m-0 text-sm font-semibold text-slate-800">
        {nombre.format(resume.totalEtoiles)} étoile{resume.totalEtoiles === 1 ? "" : "s"} cumulée{resume.totalEtoiles === 1 ? "" : "s"}
      </p>
      <span className="text-sm text-slate-600" aria-hidden="true">·</span>
      <p className="m-0 text-sm text-slate-700">
        {nombre.format(resume.nombreAvis)} avis reçu{resume.nombreAvis === 1 ? "" : "s"}
      </p>
    </aside>
  );
}
