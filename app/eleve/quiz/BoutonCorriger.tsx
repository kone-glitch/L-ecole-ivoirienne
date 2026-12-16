"use client";

import { useFormStatus } from "react-dom";

export default function BoutonCorriger({
  texte = "Voir ma note",
  attente = "Correction…",
}: {
  texte?: string;
  attente?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="student-button student-button-primary quiz-envoyer">
      <span aria-live="polite">{pending ? attente : texte}</span>
    </button>
  );
}
