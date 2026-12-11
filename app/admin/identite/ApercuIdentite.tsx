"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import { useFormStatus } from "react-dom";
import { enregistrerIdentite } from "./actions";

function BoutonEnregistrer() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-brand-primary" type="submit" disabled={pending}>
      {pending ? "Enregistrement…" : "Enregistrer la couleur complémentaire"}
    </button>
  );
}

export default function ApercuIdentite({
  secondaryInitiale,
}: {
  secondaryInitiale: string;
}) {
  const [secondary, setSecondary] = useState(secondaryInitiale);
  const style = {
    "--apercu-secondaire": secondary,
  } as CSSProperties;

  return (
    <form action={enregistrerIdentite} className="site-config-editor" style={style}>
      <section className="site-config-preview" aria-label="Prévisualisation des couleurs">
        <div className="site-config-preview-top">
          <span className="site-config-preview-mark" aria-hidden="true" />
          <span>L’ÉCOLE IVOIRIENNE</span>
        </div>
        <p className="site-config-preview-label">APERÇU</p>
        <h2>Apprendre, comprendre, progresser.</h2>
        <p className="site-config-preview-copy">
          Le vert d’origine reste inchangé. Seule la couleur complémentaire est personnalisable.
        </p>
        <div className="site-config-preview-actions">
          <button type="button" className="preview-primary">Créer mon compte</button>
          <button type="button" className="preview-secondary">Voir les ressources</button>
        </div>
      </section>

      <div className="site-config-fields">
        <label className="site-color-field">
          <span>Couleur principale</span>
          <span className="site-color-locked">
            <span className="site-color-swatch" aria-hidden="true" />
            <code>#0B7A4B</code>
            <span>Conservée</span>
          </span>
          <small>La couleur d’origine de l’école reste fixe.</small>
        </label>
        <label className="site-color-field">
          <span>Couleur secondaire</span>
          <span className="site-color-control">
            <input
              type="color"
              name="secondary_color"
              value={secondary}
              onChange={(event) => setSecondary(event.target.value.toUpperCase())}
              aria-label="Choisir la couleur secondaire"
            />
            <code>{secondary.toUpperCase()}</code>
          </span>
          <small>Actions principales et accents de l’interface.</small>
        </label>
        <div className="site-config-actions">
          <button
            type="button"
            className="btn btn-verre"
            onClick={() => {
              setSecondary(secondaryInitiale);
            }}
          >
            Annuler les changements
          </button>
          <BoutonEnregistrer />
        </div>
      </div>
    </form>
  );
}
