"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle, Send } from "lucide-react";
import AvatarTuteur from "./AvatarTuteur";

export default function BoutonEnvoyer({ nom, avatar }: { nom: string; avatar: string | null }) {
  const { pending } = useFormStatus();
  return (
    <div className="student-compose-submit-wrap">
      {pending ? (
        <div className="student-typing-indicator" role="status" aria-live="polite">
          <AvatarTuteur nom={nom} src={avatar} className="is-typing" />
          <span>{nom} écrit<span className="student-typing-dots" aria-hidden="true">…</span></span>
        </div>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="student-button student-button-primary student-compose-submit shrink-0 disabled:cursor-wait disabled:opacity-70"
      >
        {pending ? <LoaderCircle size={17} aria-hidden="true" className="animate-spin" /> : <Send size={17} aria-hidden="true" />}
        <span aria-live="polite">{pending ? "Préparation…" : "Envoyer"}</span>
      </button>
    </div>
  );
}

