import {COEFF_EVALUATION, moyenneEvaluations, type NoteEvaluation} from "@/lib/parcours-lecon";

export type NoteCarnet= NoteEvaluation & {titre:string;matiere:string;date:string};
const LIBELLES = {quiz:"Quiz",devoir:"Devoir",examen_blanc:"Examen blanc",grand_examen:"Grand examen"};
const nf=new Intl.NumberFormat("fr-CI",{maximumFractionDigits:2});
export default function CarnetParcours({notes}:{notes:NoteCarnet[]}) {
  const moyenne=moyenneEvaluations(notes);
  if(moyenne===null)return null;
  const ordre=[...notes].sort((a,b)=>b.date.localeCompare(a.date));
  return <section className="suivi-carte">
    <h2>Carnet de notes</h2>
    <p><strong>Moyenne générale : {nf.format(moyenne)}/20</strong></p>
    <p className="suivi-aide">Coefficients : quiz 1, devoir 2, examen blanc 2, grand examen 3. Seule la dernière note de chaque épreuve compte.</p>
    <ul className="suivi-essais">{ordre.map(n=><li key={n.id}>
      <div><strong>{n.titre}</strong><small>{LIBELLES[n.type]} · {n.matiere} · Coef. {COEFF_EVALUATION[n.type]}</small></div>
      <strong>{nf.format(20*n.points/n.maximum)}/20</strong>
    </li>)}</ul>
  </section>;
}
