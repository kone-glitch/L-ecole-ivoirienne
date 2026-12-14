"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import { useFormStatus } from "react-dom";
import { Check } from "lucide-react";
import { SITE_THEMES, type SiteThemeId } from "@/lib/site-themes";
import { enregistrerTheme } from "./actions";

function BoutonEnregistrer() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-brand-primary" type="submit" disabled={pending}>
      {pending ? "Enregistrement…" : "Appliquer à tout le site"}
    </button>
  );
}

export default function ThemeSelector({
  activeTheme,
}: {
  activeTheme: SiteThemeId;
}) {
  const [selection, setSelection] = useState<SiteThemeId>(activeTheme);

  return (
    <form action={enregistrerTheme} className="identity-theme-selector">
      <header className="identity-theme-heading">
        <div>
          <p className="site-settings-eyebrow">THÈME GLOBAL</p>
          <h2>Choisir l’identité visuelle</h2>
          <p>La palette règle les couleurs principales, les fonds, les cartes et les arrondis du site, y compris les espaces élève, parent et administration.</p>
        </div>
        <span className="identity-theme-active">Actuel : {SITE_THEMES.find((theme) => theme.id === activeTheme)?.label}</span>
      </header>

      <input type="hidden" name="theme_id" value={selection} />

      <div className="identity-theme-grid" role="radiogroup" aria-label="Thèmes du site">
        {SITE_THEMES.map((theme) => {
          const colors = {
            "--theme-page-bg": theme.page,
            "--theme-surface": theme.surface,
            "--theme-surface-alt": theme.accentSoft,
            "--theme-text": theme.text,
            "--theme-muted": theme.muted,
            "--theme-border": theme.border,
            "--theme-primary": theme.primary,
            "--theme-primary-strong": theme.primaryStrong,
            "--theme-link": theme.link,
            "--theme-accent": theme.accent,
            "--theme-accent-soft": theme.accentSoft,
            "--theme-sidebar": theme.sidebar,
            "--theme-on-accent": theme.onAccent,
            "--theme-radius-card": theme.radiusCard,
            "--theme-radius-control": theme.radiusControl,
          } as CSSProperties;
          const selected = selection === theme.id;

          return (
            <label className={`identity-theme-card${selected ? " is-selected" : ""}`} key={theme.id}>
              <input
                type="radio"
                name="theme_choice"
                value={theme.id}
                checked={selected}
                onChange={() => setSelection(theme.id)}
              />
              <span className="identity-theme-card-top">
                <strong>{theme.label}</strong>
                {selected ? <span className="identity-theme-check"><Check size={15} /> Sélectionné</span> : null}
              </span>
              <span className="identity-theme-description">{theme.description}</span>
              <span className="identity-theme-swatch-row" aria-hidden="true">
                {[theme.page, theme.primary, theme.accent, theme.sidebar].map((color) => (
                  <span key={color} style={{ backgroundColor: color }} />
                ))}
              </span>
              <span className="identity-theme-preview" style={colors}>
                <span className="identity-theme-preview-nav">
                  <span className="identity-theme-preview-mark" />
                  L’ÉCOLE IVOIRIENNE
                  <small>Élève · Parent · Cours</small>
                </span>
                <span className="identity-theme-preview-body">
                  <strong>Préparer le BEPC et le BAC</strong>
                  <span>Cours, annales et explications pour travailler.</span>
                  <span className="identity-theme-preview-button">Créer un compte élève</span>
                  <span className="identity-theme-preview-formula" aria-hidden="true">∑　√　π　Δ</span>
                </span>
              </span>
            </label>
          );
        })}
      </div>

      <footer className="identity-theme-actions">
        <button
          type="button"
          className="btn btn-verre"
          onClick={() => setSelection(activeTheme)}
          disabled={selection === activeTheme}
        >
          Annuler la sélection
        </button>
        <BoutonEnregistrer />
      </footer>
    </form>
  );
}
