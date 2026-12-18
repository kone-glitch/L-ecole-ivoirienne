"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { agirQuizChrono } from "./actions";
import type { EtatQuizChrono, ReponseChrono } from "./chrono-types";

const heure = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2,"0")}`;
const erreur = (s: string) => s === "limite" ? "Ta limite d’évaluations du jour est atteinte." :
  s === "ferme" ? "Ce quiz n’est pas ouvert." : "Le quiz n’a pas pu être chargé. Réessaie.";

export function CommencerQuiz({ id, duree, ferme }: { id: string; duree: number; ferme: string | null }) {
  const routeur = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return <section className="quiz-carte">
    <p>Tu as {Math.round(duree / 60)} minutes dès que tu commences. Le chronomètre continue si tu quittes la page.</p>
    {ferme ? <p>Fermeture le {new Date(ferme).toLocaleString("fr-FR",{timeZone:"Africa/Abidjan"})} (heure d’Abidjan).</p> : null}
    <button type="button" className="student-button student-button-primary" disabled={busy} onClick={async () => {
      setBusy(true); setMessage("");
      try {
        const r = await agirQuizChrono(id,"commencer");
        if (r.statut === "termine") routeur.replace(`/eleve/quiz/resultat/${r.resultat}`);
        else if (r.statut === "cours") routeur.refresh();
        else { setMessage(erreur(r.statut)); setBusy(false); }
      } catch { setMessage(erreur("erreur")); setBusy(false); }
    }}>{busy ? "Ouverture…" : "Commencer le quiz"}</button>
    {message ? <p role="alert">{message}</p> : null}
  </section>;
}

export default function QuizChrono({ id, etat, enonces, exercices, choixRendus }: {
  id: string;
  etat: Extract<EtatQuizChrono,{statut:"cours"}>;
  enonces: ReactNode[];
  exercices: ReactNode[];
  choixRendus: ReactNode[][];
}) {
  const routeur=useRouter();
  const recalculer=useRef(0);
  const [secondes,setSecondes]=useState(Math.max(0,Math.ceil((Date.parse(etat.echeance)-Date.parse(etat.serveur))/1000)));
  const [reponses,setReponses]=useState(etat.reponses);
  const [envoi,setEnvoi]=useState(false);
  const [etatSauve,setEtatSauve]=useState<"enregistre"|"attente"|"erreur">("enregistre");
  const file=useRef(new Map<string,ReponseChrono>());
  const sauvegarde=useRef<Promise<boolean>|null>(null);
  const fin=useRef(false);
  const expirationVue=useRef(false);

  const resultat=(r: EtatQuizChrono) => {
    if(r.statut!=="termine") return false;
    fin.current=true; file.current.clear();
    routeur.replace(`/eleve/quiz/resultat/${r.resultat}`);
    return true;
  };
  const vider=():Promise<boolean>=>{
    if(sauvegarde.current) return sauvegarde.current;
    if(fin.current) return Promise.resolve(true);
    const t=async()=>{
      while(file.current.size&&!fin.current){
        const [q,value]=file.current.entries().next().value!;
        file.current.delete(q);
        try {
          const r=await agirQuizChrono(id,"sauver",q,value);
          if(resultat(r)) break;
          if(r.statut!=="sauve") throw Error(r.statut);
        } catch {
          if(!file.current.has(q))file.current.set(q,value);
          setEtatSauve("erreur");return false;
        }
      }
      setEtatSauve("enregistre");return true;
    };
    sauvegarde.current=Promise.resolve().then(t).finally(()=>{sauvegarde.current=null});
    return sauvegarde.current;
  };
  const changer=(q:string,v:ReponseChrono)=>{
    setReponses((x)=>({...x,[q]:v})); file.current.set(q,v);setEtatSauve("attente");
    void vider();
  };

  useEffect(()=>{
    recalculer.current=performance.now()+Date.parse(etat.echeance)-Date.parse(etat.serveur);
    let timeout:ReturnType<typeof setTimeout>|undefined;
    const verifier=async()=>{
      if(fin.current) return;
      try{
        const r=await agirQuizChrono(id,"lire");
        if(r.statut==="termine"){
          fin.current=true;routeur.replace(`/eleve/quiz/resultat/${r.resultat}`);return;
        }
        if(r.statut==="cours"){
          recalculer.current=performance.now()+Date.parse(r.echeance)-Date.parse(r.serveur);
          expirationVue.current=false;
          return;
        }
      }catch{/* La base finalise indépendamment du navigateur. */}
      timeout=setTimeout(verifier,2500);
    };
    const tick=()=>{
      const reste=Math.max(0,Math.ceil((recalculer.current-performance.now())/1000));
      setSecondes(reste);
      if(reste===0&&!expirationVue.current){expirationVue.current=true;void verifier();}
    };
    tick();
    const timer=setInterval(tick,250);
    return()=>{clearInterval(timer);clearTimeout(timeout);};
  },[etat.echeance,etat.serveur,id,routeur]);

  return <>
    <p className="quiz-reprise"><strong>Temps restant : <span role="timer" aria-live="off">{heure(secondes)}</span></strong></p>
    <p role="status" className="quiz-consigne">{secondes===0?"Temps écoulé. Calcul de ta note…":
      etatSauve==="attente"?"Enregistrement des réponses…":etatSauve==="erreur"?"Certaines réponses n’ont pas été enregistrées. Vérifie ta connexion.":"Réponses enregistrées."}</p>
    {etatSauve==="erreur"&&secondes>0?<button type="button" className="student-button student-button-secondary" onClick={()=>void vider()}>Réessayer l’enregistrement</button>:null}
    <form className="quiz-questions" onSubmit={async(e)=>{
      e.preventDefault();if(envoi||fin.current||secondes===0)return;
      setEnvoi(true);
      if(!await vider()){setEnvoi(false);return;}
      try{ if(!resultat(await agirQuizChrono(id,"terminer"))){setEnvoi(false);setEtatSauve("erreur");} }
      catch{setEnvoi(false);setEtatSauve("erreur");}
    }}>
      {etat.questions.map((q,i)=><fieldset key={q.id} className="quiz-carte" disabled={envoi||secondes===0}>
        <legend className="quiz-numero">Question {i+1}</legend>
        {exercices[i]}
        <div className="quiz-enonce">{enonces[i]}</div>
        {q.ecrite?<label className="grid gap-2">Ta réponse (courte)
          <input type="text" className="rounded border p-3" maxLength={300} value={String(reponses[q.id]??"")}
            onChange={(e)=>changer(q.id,e.currentTarget.value)} />
        </label>:q.choices.map((choix,n)=><label key={n} className="quiz-choix">
          <input name={q.id} type="radio" checked={reponses[q.id]===n} onChange={()=>changer(q.id,n)} />
          <span>{choixRendus[i]?.[n] ?? choix}</span>
        </label>)}
      </fieldset>)}
      <button type="submit" className="student-button student-button-primary" disabled={envoi||secondes===0}>Terminer le quiz</button>
    </form>
  </>;
}
