"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Download, FileText, Sparkles, Trash2 } from "lucide-react";
import { effacer, enregistrerFichier, lister, type CopieLocale } from "./appareil";
import { nomLecon, numeroLecon, parMatiere } from "@/lib/lecons";

export default function ListeCopies({ eleve }: { eleve: string }) {
  const [copies, setCopies] = useState<CopieLocale[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [message, setMessage] = useState("");
  const [ouverte, setOuverte] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    setCopies(null);
    setErreur(false);
    setMessage("");
    setOuverte(null);
    lister(eleve).then((liste) => { if (actif) setCopies(liste); }, () => { if (actif) setErreur(true); });
    return () => { actif = false; };
  }, [eleve]);

  async function supprimer(c: CopieLocale) {
    if (!confirm(`Supprimer « ${c.titre} » de cet appareil ?`)) return;
    setMessage("");
    try {
      await effacer(c.cle);
      setCopies((liste) => liste?.filter((x) => x.cle !== c.cle) ?? null);
      setOuverte((id) => id === c.cle ? null : id);
      setMessage("Téléchargement supprimé de cet appareil.");
    } catch {
      setMessage("La suppression a échoué. Réessaie.");
    }
  }

  if (erreur)
    return (
      <p role="alert" className="student-empty-state">
        Ce navigateur ne permet pas de lire tes téléchargements. Cherche le fichier dans les téléchargements de ton appareil.
      </p>
    );
  if (!copies) return <p role="status" className="student-empty-state">Chargement…</p>;
  if (!copies.length)
    return (
      <p className="student-empty-state">
        Rien sur cet appareil pour l’instant. Ouvre un cours du jour ou la correction d’un quiz ou d’un examen, puis appuie sur « Télécharger ».
      </p>
    );
  return (
    <div className="student-library-groups">
      <p role="status" aria-live="polite">{message}</p>
      {parMatiere(copies, (c) => c.matiere, (c) => numeroLecon(c.numero, c.lecon ?? c.titre)).map(([matiere, liste]) => <section key={matiere} className="student-library-group">
      <h3>{matiere}</h3>
      <ul className="student-resource-list">
      {liste.map((c) => (
        <li key={c.cle} className="copie-locale">
          <div className="copie-locale-tete">
            <span className="student-resource-icon"><FileText size={19} aria-hidden="true" /></span>
            <div>
              <strong>{c.titre}</strong>
              {c.lecon ? <small>{nomLecon(c.numero, c.lecon)}</small> : null}
              <small>{c.genre === "cours" ? "Cours du jour · " : c.genre === "ressource" ? "Fiche ou cours · " : "Corrigé · "}téléchargé le {new Date(c.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</small>
            </div>
          </div>
          <div className="quiz-actions">
            <button type="button" aria-expanded={ouverte === c.cle} aria-label={`${ouverte === c.cle ? "Fermer" : "Revoir"} : ${c.titre}`} onClick={() => setOuverte(ouverte === c.cle ? null : c.cle)} className="student-button student-button-primary">
              {ouverte === c.cle ? "Fermer" : "Revoir"}
            </button>
            {/* Les réponses d'un cours sont déjà celles du tuteur, et leur texte ne reste que 30 jours sur le site. */}
            {c.genre === "ressource" ? (
              <Link href={`/eleve/tuteur?fiche=${c.id}`} className="student-button student-button-secondary">
                <Sparkles size={17} aria-hidden="true" /> Me l’expliquer
              </Link>
            ) : c.genre ? null : (
              <Link href={`/eleve/tuteur?copie=${c.id}`} className="student-button student-button-secondary">
                <Sparkles size={17} aria-hidden="true" /> Me l’expliquer
              </Link>
            )}
            <button type="button" onClick={() => enregistrerFichier(c.titre, c.fichier)} aria-label={`Télécharger le fichier : ${c.titre}`} className="student-button student-button-secondary">
              <Download size={17} aria-hidden="true" /> Fichier
            </button>
            <button type="button" onClick={() => supprimer(c)} className="student-button student-button-secondary" aria-label={`Supprimer ${c.titre}`}>
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
          {ouverte === c.cle ? <iframe title={c.titre} sandbox="" srcDoc={c.fichier} className="copie-cadre" /> : null}
        </li>
      ))}
      </ul>
      </section>)}
    </div>
  );
}
