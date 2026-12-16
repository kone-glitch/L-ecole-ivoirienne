"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";

/** Bouton d'envoi bloqué pendant l'attente : la préparation d'un cours peut durer une minute. */
export default function BoutonCours({ children, attente, className = "student-button student-button-primary" }: { children: ReactNode; attente: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-live="polite" className={`${className} disabled:cursor-wait disabled:opacity-70`}>
      {pending ? <><LoaderCircle size={17} aria-hidden="true" className="animate-spin" /> {attente}</> : children}
    </button>
  );
}
