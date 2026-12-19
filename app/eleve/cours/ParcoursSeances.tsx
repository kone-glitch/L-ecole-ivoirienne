"use client";

import {useRouter} from "next/navigation";
import {agirQuizChrono} from "../quiz/actions";
import {useEffect,useState,useTransition} from "react";
import Contenu from "../tuteur/Contenu";
import {agirParcours,type EtatParcours} from "./parcours-actions";
import {progressionLecon,moyenneEvaluations,DELAI_DEVOIR_MS} from "@/lib/parcours-lecon";

type Etat = Extract<EtatParcours,{statut:"ok"}>;
export default function ParcoursSeances({id,initial}:{id:string;initial:Etat}) {
  const routeur=useRouter();
  const [etat,setEtat]=useState(initial);
  const [actuelle,setActuelle]=useState<number|null>(null);
  const [tick,setTick]=useState(0);
  const [base,setBase]=useState(()=>Date.parse(initial.serveur));
  const [message,setMessage]=useState("");
  const [pageDevoir,setPageDevoir]=useState(0);
  const [choix,setChoix]=useState<Record<string,number>>({});
  const [occupe,transition]=useTransition();
  useEffect(()=>{const t0=performance.now();const h=setInterval(()=>setTick(performance.now()-t0),500);return ()=>clearInterval(h);},[base]);
  const now=base+tick;
  const p=progressionLecon(now,etat.ouvertures,etat.fin);
  const devoirEstOuvert=now>=Date.parse(etat.publication)+DELAI_DEVOIR_MS;
  useEffect(()=>{
    if(!devoirEstOuvert||etat.devoir||Date.parse(initial.serveur)>=Date.parse(initial.publication)+DELAI_DEVOIR_MS)return;
    let present=true;
    void agirParcours(id,"lire").then(r=>{if(present&&r.statut==="ok"&&r.devoir)setEtat(e=>({...e,devoir:r.devoir}));});
    return ()=>{present=false;};
  },[devoirEstOuvert,etat.devoir,id,initial.serveur,initial.publication]);
  const noteDevoir=etat.devoir?.resultat?.note;
  const moyenne=moyenneEvaluations([
    ...(etat.note_quiz==null?[]:[{id:"quiz",type:"quiz" as const,points:etat.note_quiz,maximum:20}]),
    ...(noteDevoir==null?[]:[{id:"devoir",type:"devoir" as const,points:noteDevoir,maximum:20}]),
  ]);
  function agir(action:"ouvrir"|"finir"|"rendre",index?:number) {
    setMessage("");
    transition(async()=>{
      try{
        const r=await agirParcours(id,action,index,action==="rendre"?choix:undefined);
        if(r.statut!=="ok"){setMessage("Cette action n’est pas encore disponible.");return;}
        setBase(Date.parse(r.serveur));setTick(0);
        setEtat(e=>({...r,texte:action==="ouvrir"?r.texte:e.texte}));
        if(action==="ouvrir")setActuelle(index??null);
      }catch{setMessage("Vérifie ta connexion puis réessaie.");}
    });
  }
  return <section className="grid gap-4">
    <nav aria-label="Séances de la leçon" className="grid gap-2 sm:grid-cols-3">
      {p.seances.map(s=><div key={s.numero}>
        <button type="button" aria-pressed={actuelle===s.numero} className="student-button student-button-primary w-full disabled:opacity-55"
          disabled={occupe||!s.accessible} onClick={()=>agir("ouvrir",s.numero)}>Séance {s.numero}</button>
        {!s.accessible&&<p className="mt-1 text-sm text-slate-600">
          {s.ouverture===null?"Ouvre d’abord la séance précédente.": "Disponible dans "+ Math.max(1,Math.ceil((s.ouverture-now)/60000))+" min."}
        </p>}
      </div>)}
    </nav>
    {message&&<p role="status">{message}</p>}
    {!etat.texte&&!message&&<p className="text-sm text-slate-600">Choisis une séance pour afficher le cours.</p>}
    {etat.texte&&<article className="student-document-card min-w-0 overflow-x-auto rounded-lg border bg-white p-5"><Contenu texte={etat.texte}/></article>}
    {actuelle===3&&!etat.fin&&<button className="student-button student-button-primary" type="button" disabled={occupe} onClick={()=>agir("finir")}>Terminer la séance 3</button>}
    {etat.quiz&&<button type="button" disabled={occupe} className="student-button student-button-primary" onClick={()=>{
      const quiz=etat.quiz;if(!quiz)return;setMessage("");
      transition(async()=>{
        try{
          const r=await agirQuizChrono(quiz,"commencer");
          if(r.statut==="cours"){routeur.push("/eleve/quiz/"+quiz);return;}
          if(r.statut==="termine"){routeur.push("/eleve/quiz/resultat/"+r.resultat);return;}
          setMessage(r.statut==="limite"?"Ta limite de quiz du jour est atteinte.":"Le quiz n’est pas disponible.");
        }catch{setMessage("Vérifie ta connexion puis réessaie.");}
      });
    }}>Commencer le quiz · 10 minutes</button>}
    {moyenne!==null&&<p>Moyenne de la leçon : {moyenne.toLocaleString("fr-CI")}/20</p>}
    {etat.devoir&&<form className="grid gap-4 rounded-lg border p-4" onSubmit={e=>{e.preventDefault();agir("rendre");}}>
      <h2 className="text-lg font-bold">Devoir de la leçon</h2>
      {etat.devoir.resultat?<p role="status">Note du devoir : {etat.devoir.resultat.note}/20</p>:null}
      {etat.devoir.questions.map((q,i)=>(etat.devoir?.resultat||i===pageDevoir)&&<fieldset key={q.id} disabled={occupe||!!etat.devoir?.resultat}>
        <legend><Contenu texte={String(i+1)+". "+q.question}/></legend>
        {q.choices.map((c,j)=><label key={j} className="flex gap-2"><input type="radio" name={q.id} value={j} checked={choix[q.id]===j} onChange={()=>setChoix(x=>({...x,[q.id]:j}))}/><Contenu texte={c}/></label>)}
        {etat.devoir?.resultat?.details.filter(d=>d.id===q.id).map(d=><div key={d.id}><strong>Corrigé</strong><Contenu texte={d.corrige}/></div>)}
      </fieldset>)}
      {!etat.devoir.resultat&&<div className="flex flex-wrap items-center gap-2">
        <p role="status" className="w-full text-sm">Question {pageDevoir+1} sur {etat.devoir.questions.length}</p>
        {pageDevoir>0&&<button type="button" className="student-button student-button-secondary" onClick={()=>setPageDevoir(i=>i-1)}>Précédente</button>}
        {pageDevoir<etat.devoir.questions.length-1
          ? <button type="button" className="student-button student-button-primary" onClick={()=>setPageDevoir(i=>i+1)}>Suivante</button>
          : <button type="submit" className="student-button student-button-primary" disabled={occupe}>Rendre le devoir</button>}
      </div>}
      {etat.devoir.resultat?.corrige&&<section className="min-w-0 overflow-x-auto rounded border bg-white p-4" aria-label="Corrigé complet du devoir">
        <h3 className="text-lg font-bold">Corrigé complet du devoir</h3><Contenu texte={etat.devoir.resultat.corrige}/>
      </section>}
    </form>}
  </section>;
}
