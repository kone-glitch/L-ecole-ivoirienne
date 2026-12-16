"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import { enregistrerFichier, garder } from "./appareil";

/** Télécharge une copie corrigée (ou un cours du jour) et la garde dans « Mes téléchargements », sur cet appareil seulement. */
export default function BoutonCopie({ id, eleve, titre, libelle, genre, matiere, numero, lecon }: {
  id: string; eleve: string; titre: string; libelle: string; genre?: "cours" | "ressource"; matiere?: string; numero?: number | null; lecon?: string;
}) {
  const [etat, setEtat] = useState<"pret" | "encours" | "garde" | "fichier" | "erreur">("pret");

  async function telecharger() {
    setEtat("encours");
    try {
      const url = genre === "cours" ? `/eleve/tuteur/cours/${id}` : genre === "ressource"
        ? `/telecharger?id=${encodeURIComponent(id)}&format=html` : `/eleve/quiz/resultat/${id}/copie`;
      const reponse = await fetch(url, { cache: "no-store" });
      // Une session expirée peut rediriger vers la connexion avec un statut 200.
      if (!reponse.ok || reponse.redirected || !reponse.headers.get("content-type")?.includes("text/html")) throw new Error();
      const fichier = await reponse.text();
      enregistrerFichier(titre, fichier);
      // Navigation privée ou mémoire pleine : le fichier est quand même téléchargé.
      setEtat(await garder({ eleve, id, titre, fichier, genre, matiere, numero, lecon }).then(() => "garde" as const, () => "fichier" as const));
    } catch {
      setEtat("erreur");
    }
  }

  return (
    <>
      <button type="button" onClick={telecharger} disabled={etat === "encours"} className="student-button student-button-secondary">
        <Download size={17} aria-hidden="true" /> {etat === "encours" ? "Téléchargement…" : libelle}
      </button>
      <p role="status" className="copie-etat">
        {etat === "garde" ? (
          <>
            C’est téléchargé. Tu le retrouves dans <Link href="/eleve/telechargements">Mes téléchargements</Link>, sur cet appareil.
          </>
        ) : etat === "fichier" ? (
          "Le fichier est téléchargé. Ce navigateur ne permet pas de le garder dans ton espace."
        ) : etat === "erreur" ? (
          "Le téléchargement n’a pas marché. Vérifie ta connexion et reconnecte-toi si nécessaire."
        ) : null}
      </p>
    </>
  );
}
