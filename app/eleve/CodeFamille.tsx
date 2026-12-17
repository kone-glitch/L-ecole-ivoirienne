"use client";

import { useState } from "react";
import { Check, Copy, Link2, UsersRound } from "lucide-react";
import { genererCodeFamille } from "./code-famille/actions";

export default function CodeFamille({ code, erreur }: { code: string | null; erreur?: boolean }) {
  const [copie, setCopie] = useState(false);
  const [copieImpossible, setCopieImpossible] = useState(false);

  async function copierCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopie(true);
      setCopieImpossible(false);
    } catch {
      setCopie(false);
      setCopieImpossible(true);
    }
  }

  return (
    <section className="student-family-link-card" aria-labelledby="student-family-link-title">
      <div className="student-family-link-icon" aria-hidden="true"><UsersRound size={21} /></div>
      <div className="student-family-link-content">
        <h2 id="student-family-link-title">Relier mon compte à celui d’un parent</h2>
        <p>
          Donne ce code à ton parent. Dans son espace parent, il pourra le saisir dans
          « Lier un enfant déjà inscrit ».
        </p>

        {code && /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(code) ? (
          <div className="student-family-code-row">
            <output className="student-family-code" aria-label={`Code famille ${code}`}>{code}</output>
            <button type="button" onClick={copierCode} className="student-family-copy-button">
              {copie ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copie ? "Copié" : "Copier le code"}
            </button>
          </div>
        ) : (
          <form action={genererCodeFamille}>
            <button type="submit" className="student-family-copy-button">
              <Link2 size={16} aria-hidden="true" /> {code ? "Renouveler mon code famille" : "Créer mon code famille"}
            </button>
          </form>
        )}

        <p className="student-family-link-status" role="status">
          {erreur
            ? "Le code n’a pas pu être créé. Réessaie dans un instant."
            : copieImpossible
              ? "La copie automatique n’est pas disponible. Tu peux sélectionner le code et le copier."
              : copie
                ? "Code copié. Tu peux maintenant l’envoyer à ton parent."
                : "Le code est personnel : transmets-le uniquement à ton parent."}
        </p>
      </div>
    </section>
  );
}
