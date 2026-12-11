"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Role = "principal" | "standard" | "premium";
type Couleurs = Record<Role, string>;

const DEFAUTS: Couleurs = {
  principal: "#0B7A4B",
  standard: "#F77F00",
  premium: "#6D28D9",
};

const CLE = "ecole-ivoirienne-couleurs-boutons-v1";

const PALETTE = [
  { nom: "Vert actuel", hex: "#0B7A4B" },
  { nom: "Orange actuel", hex: "#F77F00" },
  { nom: "Violet actuel", hex: "#6D28D9" },
  { nom: "Or doré", hex: "#D4A017" },
  { nom: "Bleu royal", hex: "#2563EB" },
  { nom: "Bleu marine", hex: "#1E3A8A" },
  { nom: "Vert pétrole", hex: "#0F766E" },
  { nom: "Vert forêt", hex: "#166534" },
  { nom: "Bordeaux", hex: "#9F1239" },
  { nom: "Prune", hex: "#7E22CE" },
  { nom: "Rouge profond", hex: "#B91C1C" },
  { nom: "Gris ardoise", hex: "#475569" },
  { nom: "Anthracite", hex: "#1F2937" },
];

const LIBELLES: Record<Role, string> = {
  principal: "Principal",
  standard: "Standard",
  premium: "Premium",
};

function couleurValide(valeur: unknown): valeur is string {
  return typeof valeur === "string" && /^#[0-9a-fA-F]{6}$/.test(valeur);
}

function couleurTexte(hex: string) {
  const morceaux = hex.slice(1).match(/.{2}/g) ?? ["00", "00", "00"];
  const [r, g, b] = morceaux.map((m) => parseInt(m, 16) / 255);

  const convertir = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

  const luminosite =
    0.2126 * convertir(r) + 0.7152 * convertir(g) + 0.0722 * convertir(b);

  return luminosite > 0.18 ? "#14213D" : "#FFFFFF";
}

const Contexte = createContext<{
  couleurs: Couleurs;
  changer: (role: Role, couleur: string) => void;
} | null>(null);

export function ThemeBoutonsProvider({ children }: { children: ReactNode }) {
  const [couleurs, setCouleurs] = useState<Couleurs>(DEFAUTS);
  const [pret, setPret] = useState(false);

  useEffect(() => {
    try {
      const sauvegarde = localStorage.getItem(CLE);

      if (sauvegarde) {
        const lues = JSON.parse(sauvegarde) as Partial<Couleurs>;

        setCouleurs({
          principal: couleurValide(lues.principal) ? lues.principal : DEFAUTS.principal,
          standard: couleurValide(lues.standard) ? lues.standard : DEFAUTS.standard,
          premium: couleurValide(lues.premium) ? lues.premium : DEFAUTS.premium,
        });
      }
    } catch {
      // Les couleurs par défaut restent utilisées si la sauvegarde est illisible.
    }

    setPret(true);
  }, []);

  useEffect(() => {
    if (!pret) return;

    const racine = document.documentElement;

    (Object.keys(couleurs) as Role[]).forEach((role) => {
      racine.style.setProperty(`--bouton-${role}`, couleurs[role]);
      racine.style.setProperty(
        `--texte-bouton-${role}`,
        couleurTexte(couleurs[role]),
      );
    });

    try {
      localStorage.setItem(CLE, JSON.stringify(couleurs));
    } catch {
      // Les couleurs restent actives même si leur sauvegarde est indisponible.
    }
  }, [couleurs, pret]);

  function changer(role: Role, couleur: string) {
    if (couleurValide(couleur)) {
      setCouleurs((actuelles) => ({ ...actuelles, [role]: couleur }));
    }
  }

  return (
    <Contexte.Provider value={{ couleurs, changer }}>
      {children}
    </Contexte.Provider>
  );
}

export function ReglagesCouleursBoutons() {
  const contexte = useContext(Contexte);
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    if (!ouvert) return;

    function fermerAvecEchap(e: KeyboardEvent) {
      if (e.key === "Escape") setOuvert(false);
    }

    window.addEventListener("keydown", fermerAvecEchap);
    return () => window.removeEventListener("keydown", fermerAvecEchap);
  }, [ouvert]);

  if (!contexte) {
    throw new Error("ReglagesCouleursBoutons doit être dans ThemeBoutonsProvider.");
  }

  const { couleurs, changer } = contexte;

  const boutons: { role: Role; classe: string }[] = [
    { role: "principal", classe: "btn-primaire" },
    { role: "standard", classe: "btn-standard" },
    { role: "premium", classe: "btn-premium" },
  ];

  return (
    <>
      <button
        type="button"
        className="btn btn-verre"
        onClick={() => setOuvert(true)}
      >
        Modifier les couleurs
      </button>

      {ouvert && (
        <div
          className="theme-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOuvert(false);
          }}
        >
          <section
            className="theme-modal verre-fort p-5 sm:p-7"
            role="dialog"
            aria-modal="true"
            aria-labelledby="titre-couleurs"
          >
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <p className="puce puce-orange">Personnalisation</p>
                <h2 id="titre-couleurs" className="mt-3 text-2xl font-bold">
                  Couleur des boutons
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Tes choix seront gardés dans ce navigateur.
                </p>
              </div>

              <button
                type="button"
                className="btn btn-verre"
                onClick={() => setOuvert(false)}
              >
                Fermer
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {boutons.map(({ role, classe }) => {
                const actuelle = couleurs[role];
                const options = PALETTE.some((p) => p.hex === actuelle)
                  ? PALETTE
                  : [{ nom: "Couleur actuelle", hex: actuelle }, ...PALETTE];

                return (
                  <article
                    key={role}
                    className="verre flex flex-col rounded-2xl p-4"
                  >
                    <h3 className="font-bold">{LIBELLES[role]}</h3>

                    <button
                      type="button"
                      className={`btn ${classe} mt-3 w-full`}
                    >
                      Aperçu {LIBELLES[role].toLowerCase()}
                    </button>

                    <p className="mb-2 mt-5 text-sm font-semibold">
                      Couleurs proposées
                    </p>

                    <div className="flex flex-wrap gap-2">
                      {options.map((option) => (
                        <button
                          key={`${role}-${option.hex}`}
                          type="button"
                          className={`theme-swatch ${
                            actuelle === option.hex ? "theme-swatch-active" : ""
                          }`}
                          style={{ backgroundColor: option.hex }}
                          title={`${option.nom} — ${option.hex}`}
                          aria-label={`Choisir ${option.nom} pour ${LIBELLES[role]}`}
                          aria-pressed={actuelle === option.hex}
                          onClick={() => changer(role, option.hex)}
                        />
                      ))}
                    </div>

                    <p className="mt-2 text-xs text-slate-600">
                      Actuelle : <strong>{actuelle}</strong>
                    </p>

                    <label className="mt-4 text-sm font-semibold">
                      Choisir une autre couleur
                      <input
                        type="color"
                        value={actuelle}
                        onChange={(e) => changer(role, e.target.value)}
                        className="mt-2 h-11 w-full cursor-pointer rounded-lg border p-1"
                      />
                    </label>
                  </article>
                );
              })}
            </div>

            <p className="mt-5 text-sm text-slate-600">
              Le fond de la page ne changera pas.
            </p>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                className="btn btn-primaire"
                onClick={() => setOuvert(false)}
              >
                Terminer
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}