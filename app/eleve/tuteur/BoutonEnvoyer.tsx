"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LoaderCircle, Send } from "lucide-react";

/**
 * Envoie la question et la montre tout de suite dans la conversation, puis que le tuteur réfléchit.
 * `rendu` change à chaque réponse du serveur : l'attente est alors terminée, réussie ou non.
 */
export default function BoutonEnvoyer({ nom, rendu }: { nom: string; rendu: number }) {
  const bouton = useRef<HTMLButtonElement>(null);
  const [envoi, setEnvoi] = useState<{ question: string; zone: HTMLElement | null } | null>(null);

  useEffect(() => setEnvoi(null), [rendu]);

  useEffect(() => {
    const formulaire = bouton.current?.form;
    if (!formulaire) return;
    const suivre = () =>
      setEnvoi({
        question: String(new FormData(formulaire).get("question") ?? "").trim(),
        zone: document.getElementById("tuteur-en-cours"),
      });
    formulaire.addEventListener("submit", suivre);
    return () => formulaire.removeEventListener("submit", suivre);
  }, []);

  useEffect(() => {
    if (envoi) envoi.zone?.scrollIntoView({ block: "center" });
  }, [envoi]);

  return (
    <>
      <button
        ref={bouton}
        type="submit"
        disabled={Boolean(envoi)}
        className="student-button student-button-primary student-compose-submit shrink-0 disabled:cursor-wait disabled:opacity-70"
      >
        {envoi ? <LoaderCircle size={17} aria-hidden="true" className="animate-spin" /> : <Send size={17} aria-hidden="true" />}
        <span>{envoi ? "Envoi…" : "Envoyer"}</span>
      </button>
      {envoi?.zone
        ? createPortal(
            <>
              <div className="student-message-user ml-auto max-w-[88%] whitespace-pre-line rounded-2xl rounded-br-md border border-vert-ci/25 bg-vert-ci/10 p-4 leading-relaxed">
                {envoi.question}
              </div>
              <p role="status" className="student-tutor-thinking">
                {nom} réfléchit<span aria-hidden="true"><i /><i /><i /></span>
              </p>
            </>,
            envoi.zone,
          )
        : null}
    </>
  );
}
