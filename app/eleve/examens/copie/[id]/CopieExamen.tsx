"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Timer } from "lucide-react";
import { chrono } from "@/lib/examens";
import { rendreCopie, sauverCopie } from "../../actions";

type Etat = "pret" | "enregistrement" | "enregistre" | "hors-ligne";

const MESSAGES: Record<Etat, string> = {
  pret: "Tes réponses s’enregistrent toutes seules.",
  enregistrement: "Enregistrement…",
  enregistre: "Réponses enregistrées.",
  "hors-ligne": "Connexion perdue : garde cette page ouverte, on réessaie.",
};

export default function CopieExamen({
  session,
  restant,
  total,
  children,
}: {
  session: string;
  restant: number;
  total: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const version = useRef(0);
  const rendue = useRef(false);
  const aEnregistrer = useRef(false);
  const [temps, setTemps] = useState(restant);
  const [etat, setEtat] = useState<Etat>("pret");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(false);
  const [vides, setVides] = useState<number | null>(null);

  const rendre = useCallback(async () => {
    if (rendue.current || !formulaire.current) return;
    rendue.current = true;
    if (minuteur.current) clearTimeout(minuteur.current);
    setEnvoi(true);
    setErreur(false);
    try {
      await rendreCopie(session, new FormData(formulaire.current));
      router.replace("/eleve/examens?copie=rendue");
    } catch {
      rendue.current = false;
      setEnvoi(false);
      setErreur(true);
    }
  }, [router, session]);

  // Compte à rebours calculé sur une heure de fin : il reste juste après une mise en veille du téléphone.
  useEffect(() => {
    const fin = Date.now() + restant * 1000;
    const battement = setInterval(() => {
      const reste = (fin - Date.now()) / 1000;
      setTemps(reste);
      if (reste <= 0) {
        clearInterval(battement);
        void rendre();
      }
    }, 500);
    return () => clearInterval(battement);
  }, [restant, rendre]);

  useEffect(() => () => {
    if (minuteur.current) clearTimeout(minuteur.current);
  }, []);

  const sauver = useCallback(async () => {
    if (rendue.current || !formulaire.current) return;
    const actuelle = version.current;
    setEtat("enregistrement");
    try {
      const ok = await sauverCopie(session, new FormData(formulaire.current));
      if (actuelle !== version.current) return;
      if (ok) {
        aEnregistrer.current = false;
        setEtat("enregistre");
      } else void rendre(); // L'épreuve est déjà finie côté serveur.
    } catch {
      if (actuelle !== version.current || rendue.current) return;
      setEtat("hors-ligne");
      minuteur.current = setTimeout(() => void sauver(), 5000);
    }
  }, [rendre, session]);

  // L'élève ferme la page ou change d'application : la dernière réponse part tout de suite.
  useEffect(() => {
    function depart() {
      if (document.visibilityState !== "hidden" || !aEnregistrer.current) return;
      if (minuteur.current) clearTimeout(minuteur.current);
      void sauver();
    }
    document.addEventListener("visibilitychange", depart);
    return () => document.removeEventListener("visibilitychange", depart);
  }, [sauver]);

  function changement() {
    version.current++;
    aEnregistrer.current = true;
    setVides(null);
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => void sauver(), 700);
  }

  function demander() {
    if (!formulaire.current) return;
    const repondues = [...new FormData(formulaire.current).keys()].length;
    if (repondues < total && vides === null) setVides(total - repondues);
    else void rendre();
  }

  const court = temps <= 300;
  return (
    <form
      ref={formulaire}
      className="quiz-questions"
      onChange={changement}
      onSubmit={(e) => {
        e.preventDefault();
        demander();
      }}
    >
      <div className={`examen-barre${court ? " est-court" : ""}`}>
        <strong role="timer">
          <Timer size={18} aria-hidden="true" /> {chrono(temps)}
        </strong>
        <span aria-live="polite">{MESSAGES[etat]}</span>
      </div>
      <fieldset disabled={envoi} className="examen-sujet">
        {children}
      </fieldset>
      {erreur ? (
        <p role="alert" className="quiz-alerte">
          {temps > 0
            ? "Ta copie n’est pas encore partie. Vérifie ta connexion et réessaie."
            : "Le temps est écoulé et la connexion est coupée. Les réponses déjà enregistrées sont gardées : réessaie quand le réseau revient."}
        </p>
      ) : null}
      {vides !== null ? (
        <p role="alert" className="quiz-alerte">
          Il reste {vides} question{vides > 1 ? "s" : ""} sans réponse. Appuie encore une fois pour rendre ta copie.
        </p>
      ) : null}
      <button type="submit" disabled={envoi} className="student-button student-button-primary quiz-envoyer">
        {envoi ? "Envoi…" : "Rendre ma copie"}
      </button>
    </form>
  );
}
