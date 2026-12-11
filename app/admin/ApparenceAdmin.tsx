"use client";

import { useEffect, useState } from "react";
import { Check, Palette, X } from "lucide-react";

type ThemeAdmin = {
  id: string;
  nom: string;
  sidebar: string;
  accent: string;
  fond: string;
};

const CLE_THEME = "ecole-ivoirienne-theme-admin-v1";

const THEMES: ThemeAdmin[] = [
  { id: "bleu", nom: "Bleu professionnel", sidebar: "#101D35", accent: "#2563EB", fond: "#F5F7FC" },
  { id: "or", nom: "Or doré & marine", sidebar: "#18263C", accent: "#D4A017", fond: "#FAF8F1" },
  { id: "petrole", nom: "Vert pétrole", sidebar: "#15302E", accent: "#0F766E", fond: "#F2F8F7" },
  { id: "violet", nom: "Violet élégant", sidebar: "#29213F", accent: "#6D28D9", fond: "#F6F5FB" },
  { id: "bordeaux", nom: "Bordeaux", sidebar: "#351F2D", accent: "#9F1239", fond: "#FAF5F7" },
  { id: "ardoise", nom: "Gris ardoise", sidebar: "#263447", accent: "#475569", fond: "#F4F6F8" },
];

const THEME_DEFAUT = THEMES[0];

function hexValide(valeur: unknown): valeur is string {
  return typeof valeur === "string" && /^#[0-9a-fA-F]{6}$/.test(valeur);
}

function texteContraste(hex: string) {
  const morceaux = hex.slice(1).match(/.{2}/g) ?? ["00", "00", "00"];
  const [r, g, b] = morceaux.map((m) => parseInt(m, 16) / 255);
  const lineariser = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const luminosite =
    0.2126 * lineariser(r) + 0.7152 * lineariser(g) + 0.0722 * lineariser(b);

  return luminosite > 0.18 ? "#172033" : "#FFFFFF";
}

function fondPersonnalise(accent: string) {
  const composants = accent.slice(1).match(/.{2}/g) ?? ["00", "00", "00"];
  const base = [245, 247, 252];
  const teinte = composants.map((m, index) =>
    Math.round(base[index] * 0.92 + (parseInt(m, 16) || 0) * 0.08)
      .toString(16)
      .padStart(2, "0"),
  );
  return "#" + teinte.join("");
}

function appliquerTheme(theme: ThemeAdmin) {
  const racine = document.documentElement.style;
  racine.setProperty("--admin-sidebar-bg", theme.sidebar);
  racine.setProperty("--admin-accent", theme.accent);
  racine.setProperty("--admin-accent-text", texteContraste(theme.accent));
  racine.setProperty("--admin-shell-bg", theme.fond);
  racine.setProperty(
    "--admin-sidebar-glow",
    "color-mix(in srgb, " + theme.accent + " 24%, transparent)",
  );
  racine.setProperty(
    "--admin-accent-soft",
    "color-mix(in srgb, " + theme.accent + " 10%, white)",
  );
  racine.setProperty(
    "--admin-accent-border",
    "color-mix(in srgb, " + theme.accent + " 28%, white)",
  );
}

function themeValide(valeur: unknown): valeur is ThemeAdmin {
  if (!valeur || typeof valeur !== "object") return false;
  const theme = valeur as Partial<ThemeAdmin>;
  return (
    typeof theme.id === "string" &&
    typeof theme.nom === "string" &&
    hexValide(theme.sidebar) &&
    hexValide(theme.accent) &&
    hexValide(theme.fond)
  );
}

export default function ApparenceAdmin() {
  const [selection, setSelection] = useState<ThemeAdmin>(THEME_DEFAUT);
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    try {
      const sauvegarde = localStorage.getItem(CLE_THEME);
      if (sauvegarde) {
        const theme = JSON.parse(sauvegarde) as unknown;
        if (themeValide(theme)) {
          setSelection(theme);
          appliquerTheme(theme);
        }
      }
    } catch {
      // Le thème bleu par défaut reste actif si la sauvegarde est illisible.
    }
  }, []);

  useEffect(() => {
    if (!ouvert) return;

    function fermerAvecEchap(evenement: KeyboardEvent) {
      if (evenement.key === "Escape") setOuvert(false);
    }

    window.addEventListener("keydown", fermerAvecEchap);
    return () => window.removeEventListener("keydown", fermerAvecEchap);
  }, [ouvert]);

  function choisir(theme: ThemeAdmin) {
    setSelection(theme);
    appliquerTheme(theme);
    try {
      localStorage.setItem(CLE_THEME, JSON.stringify(theme));
    } catch {
      // Le thème reste actif jusqu'à la fermeture de la page.
    }
  }

  function choisirAccent(accent: string) {
    if (!hexValide(accent)) return;
    choisir({ ...selection, id: "personnalise", nom: "Personnalisé", accent, fond: fondPersonnalise(accent) });
  }

  return (
    <>
      <button
        type="button"
        className="admin-appearance-trigger"
        onClick={() => setOuvert(true)}
        aria-haspopup="dialog"
      >
        <Palette size={17} aria-hidden="true" />
        <span>Apparence</span>
      </button>

      {ouvert && (
        <div
          className="admin-appearance-overlay"
          onMouseDown={(evenement) => {
            if (evenement.target === evenement.currentTarget) {
              setOuvert(false);
            }
          }}
        >
          <section
            className="admin-appearance-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-appearance-title"
          >
            <header className="admin-appearance-heading">
              <div>
                <p className="admin-eyebrow">PERSONNALISATION</p>
                <h2 id="admin-appearance-title">Couleurs de l’administration</h2>
                <p>Choisis un thème pour la barre latérale et l’espace admin.</p>
              </div>
              <button
                type="button"
                className="admin-appearance-close"
                aria-label="Fermer"
                onClick={() => setOuvert(false)}
              >
                <X size={19} />
              </button>
            </header>

            <div className="admin-theme-grid">
              {THEMES.map((theme) => {
                const actif = selection.id === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    className={
                      "admin-theme-option" + (actif ? " is-selected" : "")
                    }
                    aria-pressed={actif}
                    onClick={() => choisir(theme)}
                  >
                    <span className="admin-theme-preview" aria-hidden="true">
                      <span
                        className="admin-theme-preview-sidebar"
                        style={{ backgroundColor: theme.sidebar }}
                      />
                      <span
                        className="admin-theme-preview-content"
                        style={{ backgroundColor: theme.fond }}
                      >
                        <span style={{ backgroundColor: theme.accent }} />
                        <span />
                      </span>
                    </span>
                    <span className="admin-theme-option-caption">
                      <span>{theme.nom}</span>
                      {actif && (
                        <span className="admin-theme-current">
                          <Check size={14} /> Actuel
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <label className="admin-custom-accent">
              <span>Ou choisis une couleur personnalisée</span>
              <input
                type="color"
                value={selection.accent}
                onChange={(evenement) => choisirAccent(evenement.target.value)}
                aria-label="Choisir la couleur principale de l’administration"
              />
              <small>
                Cette couleur ajuste les accents et teinte légèrement le fond admin.
                Le reste du site ne change pas.
              </small>
            </label>

            <footer className="admin-appearance-footer">
              <span>Enregistré dans ce navigateur</span>
              <button
                type="button"
                className="admin-appearance-done"
                onClick={() => setOuvert(false)}
              >
                Terminer
              </button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}


