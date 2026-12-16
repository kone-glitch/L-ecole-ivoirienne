"use client";

import { Star } from "lucide-react";

/** Cinq étoiles à toucher : ouvre la fenêtre d'avis avec la note déjà choisie. Rien n'est envoyé avant confirmation. */
export default function NoterEtoiles() {
  return (
    <div className="flex items-center" role="group" aria-label="Noter L’École Ivoirienne">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className="p-1.5 text-amber-600 hover:text-amber-500"
          aria-label={`Donner ${n} étoile${n > 1 ? "s" : ""}`}
          onClick={() => window.dispatchEvent(new CustomEvent("avis:ouvrir", { detail: n }))}
        >
          <Star size={26} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
