import { rangLisible, type Classement } from "@/lib/classement";

const nombre = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

export default function TableauClassement({
  classement,
  epreuves = false,
  classes = false,
}: {
  classement: Classement;
  epreuves?: boolean;
  classes?: boolean;
}) {
  if (!classement.lignes.length) return <p className="text-sm text-slate-600">Aucune copie notée pour l’instant.</p>;
  return (
    <>
      <p className="mb-2 text-sm text-slate-600">
        {classement.lignes.length} élève(s) classé(s) · moyenne {classes ? "générale" : "de la classe"} : <strong>{nombre(classement.moyenneClasse ?? 0)}/20</strong>
      </p>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm" style={{ minWidth: 0 }}>
          <thead>
            <tr className="border-b">
              <th className="px-2 py-3">Rang</th>
              <th className="px-2 py-3">Élève</th>
              {epreuves ? <th className="px-2 py-3 text-right">Épreuves</th> : null}
              <th className="px-2 py-3 text-right">Sur 20</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {classement.lignes.map((l) => (
              <tr key={l.eleveId}>
                <td className="px-2 py-3 font-semibold">{rangLisible(l.rang, l.exAequo)}</td>
                <td className="px-2 py-3">
                  {l.nom}
                  {" "}
                  {classes ? <small className="block text-slate-600">{l.classe}</small> : null}
                  {l.special ? <small className="block w-fit rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">{l.special}</small> : null}
                </td>
                {epreuves ? <td className="px-2 py-3 text-right">{l.epreuves}</td> : null}
                <td className="px-2 py-3 text-right font-semibold">{nombre(l.moyenne)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
