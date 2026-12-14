"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle, Send } from "lucide-react";

export default function BoutonEnvoyer() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="student-button student-button-primary student-compose-submit shrink-0 disabled:cursor-wait disabled:opacity-70"
    >
      {pending ? <LoaderCircle size={17} aria-hidden="true" className="animate-spin" /> : <Send size={17} aria-hidden="true" />}
      <span aria-live="polite">{pending ? "Envoi…" : "Envoyer"}</span>
    </button>
  );
}
