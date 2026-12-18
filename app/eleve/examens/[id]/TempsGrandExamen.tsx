"use client";

import { useEffect, useState } from "react";
import { chrono } from "@/lib/examens";

export default function TempsGrandExamen({ fin }: { fin: string }) {
  const [restant, garder] = useState<number | null>(null);
  useEffect(() => {
    const rafraichir = () => {
      const secondes = (Date.parse(fin) - Date.now()) / 1_000;
      garder(secondes);
      if (secondes <= 0) window.location.replace("/eleve/examens?erreur=ferme");
    };
    rafraichir();
    const id = window.setInterval(rafraichir, 1_000);
    return () => window.clearInterval(id);
  }, [fin]);
  return restant === null ? null : <p className="quiz-reprise">
    Temps restant avant la fermeture commune : <strong role="timer" aria-live="off">{chrono(restant)}</strong>
  </p>;
}
