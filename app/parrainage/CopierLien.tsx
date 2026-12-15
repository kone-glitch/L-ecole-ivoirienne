"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export default function CopierLien({ lien, libelle }: { lien: string; libelle: string }) {
  const [copie, setCopie] = useState(false);
  return (
    <div className="parrain-copier">
      <span>{libelle}</span>
      <div>
        <input readOnly value={lien} aria-label={libelle} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(lien);
              setCopie(true);
              setTimeout(() => setCopie(false), 2000);
            } catch {
              setCopie(false);
            }
          }}
        >
          {copie ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          {copie ? "Copié" : "Copier"}
        </button>
      </div>
    </div>
  );
}
