export type LeconDecouverte = { id: string; titre: string; matiere: string };
export type QuizPret = { quiz_id: string; titre: string; matiere: string; titre_lecon: string };
type Metadata = { id: string; title: string; published: boolean; offre: string; ouvre_le?: string | null; ferme_le?: string | null };
export type QuizLie = { ressource_id: string; quiz: Metadata | Metadata[] | null };
type Ligne = { id: string; titre: string; matiere: string; cours: string | null; lecon: string; pret: boolean; message: string };

export function lignesQuizDecouverte(cours: LeconDecouverte[], liens: QuizLie[], prets: QuizPret[], maintenant = Date.now()): Ligne[] {
  const parCours = new Map(cours.map(c=>[c.id,c]));
  const actifs = new Map(prets.map(q=>[q.quiz_id,q]));
  const resultats = new Map<string,Ligne>();
  for (const lien of liens) {
    const c=parCours.get(lien.ressource_id);
    const q=[lien.quiz].flat()[0];
    if(!c||!q?.published||!["standard","gratuit"].includes(q.offre)) continue;
    const pret=actifs.has(q.id);
    const message=q.ferme_le && Date.parse(q.ferme_le)<=maintenant ? "Quiz fermé."
      : q.ouvre_le && Date.parse(q.ouvre_le)>maintenant ? "Quiz programmé."
      : "À débloquer : termine la séance 3 de cette leçon.";
    resultats.set(q.id,{id:q.id,titre:q.title,matiere:c.matiere,cours:c.id,lecon:c.titre,pret,message});
  }
  // Conserve les anciens quiz que la base déclare prêts, même sans parcours en trois séances.
  for(const q of prets) if(!resultats.has(q.quiz_id))
    resultats.set(q.quiz_id,{id:q.quiz_id,titre:q.titre,matiere:q.matiere,cours:null,lecon:q.titre_lecon,pret:true,message:""});
  return [...resultats.values()];
}
