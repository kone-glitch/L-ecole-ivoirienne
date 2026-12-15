"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";

export default function CopierLien({
  lien,
  libelle,
  description,
  message,
}: {
  lien: string;
  libelle: string;
  description: string;
  message: string;
}) {
  const [etat, setEtat] = useState("");
  const messageWhatsApp = encodeURIComponent(message + " " + lien);
  const lienWhatsApp = "https://wa.me/?text=" + messageWhatsApp;

  async function copierLien() {
    try {
      await navigator.clipboard.writeText(lien);
      setEtat("Lien copié. Tu peux le coller dans une conversation.");
    } catch {
      setEtat("Copie automatique indisponible. Sélectionne le lien pour le copier.");
    }
  }

  return (
    <article className="parrain-destination">
      <div className="parrain-destination-titre">
        <h3>{libelle}</h3>
        <p>{description}</p>
      </div>
      <label className="parrain-copier">
        <span>Lien personnel</span>
        <input readOnly value={lien} aria-label={"Lien d’invitation : " + libelle} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="parrain-actions">
        <button type="button" className="parrain-copier-bouton" onClick={copierLien}>
          {etat.startsWith("Lien copié") ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
          Copier le lien
        </button>
        <a className="parrain-whatsapp" href={lienWhatsApp} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={17} aria-hidden="true" />
          Envoyer sur WhatsApp
        </a>
      </div>
      <p className="parrain-retour-copie" role="status" aria-live="polite">{etat}</p>
    </article>
  );
}
