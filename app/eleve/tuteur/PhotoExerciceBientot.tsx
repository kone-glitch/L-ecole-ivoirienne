"use client";

import { useId, useRef } from "react";
import { Camera, MessageCircle, X } from "lucide-react";

const WHATSAPP_EXERCICE = "https://wa.me/2250508123533";

// Le lanceur et le dialogue sont isolés : le parcours vision pourra remplacer ce
// dialogue lorsque les contrôles d’accès et le serveur d’images seront validés.
export default function PhotoExerciceBientot() {
  const bouton = useRef<HTMLButtonElement>(null);
  const dialogue = useRef<HTMLDialogElement>(null);
  const titre = useId();
  const description = useId();

  return (
    <>
      <button ref={bouton} type="button" className="lei-tutor-photo"
        aria-haspopup="dialog" onClick={() => dialogue.current?.showModal()}>
        <Camera size={19} aria-hidden="true" />
        <span>Photographier un exercice</span>
        <span className="lei-tutor-photo-badge">Bientôt</span>
      </button>

      <dialog ref={dialogue} className="lei-tutor-photo-dialog" aria-labelledby={titre}
        aria-describedby={description} onClose={() => bouton.current?.focus()}>
        <div className="lei-tutor-dialog-top">
          <div>
            <span className="lei-tutor-inline-badge">Bientôt</span>
            <h2 id={titre}>Photographier un exercice</h2>
          </div>
          <button type="button" className="lei-tutor-dialog-close" aria-label="Fermer"
            onClick={() => dialogue.current?.close()}>
            <X size={21} aria-hidden="true" />
          </button>
        </div>
        <p id={description}>Le tuteur ne lit pas encore les photos. Tu peux envoyer ton exercice à L’École Ivoirienne sur WhatsApp. Rien n’est envoyé automatiquement.</p>
        <p className="lei-tutor-dialog-note">Si tu es mineur, demande l’accord d’un parent. Cache ton nom et toute information personnelle avant l’envoi.</p>
        <a className="lei-tutor-whatsapp" href={WHATSAPP_EXERCICE} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={18} aria-hidden="true" />
          <span>Envoyer ma photo sur WhatsApp<br /><small>+225 05 08 12 35 33</small></span>
        </a>
      </dialog>
    </>
  );
}
