"use client";

import { useEffect, useRef, useState } from "react";
import { sauverRedige } from "../actions";

type Props = { id: string; copie: string; revision: number; echeance: number; maintenant: number };
const ERREURS: Record<string, string> = {
  erreur: "Enregistrement impossible. Vérifie la connexion ou réessaye.",
  conflit: "Une autre fenêtre a enregistré des modifications. Recharge pour reprendre la dernière version.",
  vide: "Écris une réponse avant de rendre.",
  introuvable: "La copie n’est plus accessible.",
  invalide: "Vérifie le contenu de ta copie.",
};

export default function Copie({ id, copie, revision, echeance, maintenant }: Props) {
  const [texte, setTexte] = useState(copie);
  const [reste, setReste] = useState(Math.max(0, Math.ceil((echeance - maintenant) / 1000)));
  const [rendu, setRendu] = useState(false);
  const [conflit, setConflit] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState("");
  const [visibleEnregistre, setVisibleEnregistre] = useState(copie);
  const enregistre = useRef(copie);
  const indice = useRef(revision);
  const occupe = useRef(false);

  useEffect(() => {
    const charge = performance.now();
    const maj = () => setReste(Math.max(0, Math.ceil((echeance - maintenant - (performance.now() - charge)) / 1000)));
    maj();
    const tempo = window.setInterval(maj, 500);
    return () => window.clearInterval(tempo);
  }, [echeance, maintenant]);

  async function sauver(rendre = false) {
    if (occupe.current || rendu || conflit || !reste || (!rendre && texte === enregistre.current)) return;
    occupe.current = true;
    setEnCours(true);
    try {
      const etat = await sauverRedige(id, indice.current, texte, rendre);
      if (etat === "ok") {
        enregistre.current = texte;
        setVisibleEnregistre(texte);
        indice.current += 1;
        setMessage(rendre ? "Copie rendue." : "Copie enregistrée.");
        if (rendre) setRendu(true);
      } else if (etat === "rendu") {
        setRendu(true);
      } else {
        if (etat === "conflit" || etat === "introuvable") setConflit(true);
        setMessage(ERREURS[etat] ?? ERREURS.erreur);
      }
    } catch {
      setMessage(ERREURS.erreur);
    } finally {
      occupe.current = false;
      setEnCours(false);
    }
  }

  useEffect(() => {
    if (!reste || rendu || conflit || confirmer || enCours || texte === enregistre.current) return;
    const tempo = window.setTimeout(() => { void sauver(); }, message.startsWith("Enregistrement impossible") ? 4000 : 900);
    return () => window.clearTimeout(tempo);
    // La copie envoyée correspond à la dernière édition depuis la temporisation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texte, reste > 0, rendu, conflit, confirmer, enCours, message]);

  const fermee = rendu || !reste;
  return (
    <section className="quiz-carte">
      <h2>Ta copie</h2>
      {fermee ? (
        <>
          <p role="status">L’épreuve est terminée. Seule la dernière version enregistrée compte. La note apparaîtra après correction.</p>
          <pre className="whitespace-pre-wrap break-words">{visibleEnregistre}</pre>
        </>
      ) : (
        <>
          <p>Temps restant : <strong>{Math.floor(reste / 60)} min {reste % 60} s</strong></p>
          <p>Indique les numéros des questions et détaille tes démarches. Le temps continue même si tu quittes la page.</p>
          <label className="grid gap-2">
            Réponses
            <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={20} maxLength={18000} disabled={conflit} className="rounded border p-3"/>
          </label>
          <p role="status" aria-live="polite">{texte !== visibleEnregistre && enCours ? "Enregistrement…" : message}</p>
          {confirmer ? (
            <div className="quiz-actions">
              <p>Après validation, tu ne pourras plus modifier cette copie.</p>
              <button className="student-button student-button-primary" type="button" disabled={enCours || conflit || !texte.trim()} onClick={() => {void sauver(true);}}>Confirmer</button>
              <button type="button" onClick={() => setConfirmer(false)}>Revenir à ma copie</button>
            </div>
          ) : (
            <div className="quiz-actions">
              <button type="button" disabled={enCours || conflit || texte === visibleEnregistre} onClick={() => {void sauver();}}>Enregistrer maintenant</button>
              <button className="student-button student-button-primary" type="button" disabled={conflit || !texte.trim()} onClick={() => setConfirmer(true)}>Rendre ma copie</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
