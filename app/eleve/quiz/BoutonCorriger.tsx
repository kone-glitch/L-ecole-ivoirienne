"use client";

import { useFormStatus } from "react-dom";

export default function BoutonCorriger() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="student-button student-button-primary quiz-envoyer">
      <span aria-live="polite">{pending ? "Correction…" : "Voir ma note"}</span>
    </button>
  );
}
