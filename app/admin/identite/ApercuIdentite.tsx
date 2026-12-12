"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import { useFormStatus } from "react-dom";
import { enregistrerIdentite, reinitialiserCouleur } from "./actions";

function BoutonEnregistrer() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-brand-primary" type="submit" disabled={pending}>
      {pending ? "Enregistrement…" : "Enregistrer la couleur complémentaire"}
    </button>
  );
}

export default function ApercuIdentite({
  primaryInitiale,
  primaryThemeLabel,
  secondaryInitiale,
  secondaryPersonnalisee,
}: {
  primaryInitiale: string;
  primaryThemeLabel: string;
  secondaryInitiale: string;
  secondaryPersonnalisee: boolean;
}) {
  const [secondary, setSecondary] = useState(secondaryInitiale);
  const style = {
    "--apercu-primaire": primaryInitiale,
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
          Le logo est conservé. Cette prévisualisation reprend le thème sélectionné et sa couleur d’accent.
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
            <code>{primaryInitiale}</code>
            <span>Palette « {primaryThemeLabel} »</span>
          </span>
          <small>Change le thème ci-dessus pour appliquer une autre couleur principale à tout le site.</small>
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
          <small>Remplace l’accent du thème actif sur les pages du site.</small>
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
          {secondaryPersonnalisee ? (
            <button className="btn btn-verre" type="submit" formAction={reinitialiserCouleur}>
              Rétablir la couleur du thème
            </button>
          ) : null}
          <BoutonEnregistrer />
        </div>
      </div>
    </form>
  );
}
