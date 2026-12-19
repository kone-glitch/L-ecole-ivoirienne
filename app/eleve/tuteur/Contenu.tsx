import type { ReactNode } from "react";
import Maths from "./Maths";
import { notationScolaire as formaterNotation } from "@/lib/notation-scolaire";

function TexteEnLigne({ texte, notationScolaire }: { texte: string; notationScolaire?: boolean }) {
  const morceaux = texte.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*\n]*\*)/g);
  return (
    <>
      {morceaux.map((morceau, index) => {
        if (morceau.startsWith("$") || morceau.startsWith("\\(") || morceau.startsWith("\\[")) return <Maths key={index} texte={morceau} />;
        if (morceau.startsWith("**") && morceau.endsWith("**")) {
          return <strong key={index}><Maths texte={notationScolaire ? formaterNotation(morceau.slice(2, -2)) : morceau.slice(2, -2)} /></strong>;
        }
        if (morceau.startsWith("*") && morceau.endsWith("*")) {
          return <em key={index}><Maths texte={notationScolaire ? formaterNotation(morceau.slice(1, -1)) : morceau.slice(1, -1)} /></em>;
        }
        if (morceau.startsWith("`") && morceau.endsWith("`")) {
          return <code key={index} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.92em]">{morceau.slice(1, -1)}</code>;
        }
        return <Maths key={index} texte={notationScolaire ? formaterNotation(morceau) : morceau} />;
      })}
    </>
  );
}

function TexteStructure({ texte, notationScolaire }: { texte: string; notationScolaire?: boolean }) {
  const lignes = texte.trim().split(/\r?\n/);
  const blocs: ReactNode[] = [];
  let index = 0;

  while (index < lignes.length) {
    const ligne = lignes[index].trim();
    if (!ligne) {
      index += 1;
      continue;
    }

    const titre = ligne.match(/^#{1,3}\s+(.+)$/);
    if (titre) {
      blocs.push(<h3 key={index} className="text-base font-bold text-slate-900"><TexteEnLigne notationScolaire={notationScolaire} texte={titre[1]} /></h3>);
      index += 1;
      continue;
    }

    const premierElement = ligne.match(/^(?:[-*•]\s+|\d+[.)]\s+)/);
    if (premierElement) {
      const ordonnee = /^\d/.test(ligne);
      const debut = ordonnee ? Number.parseInt(ligne, 10) : undefined;
      const items: string[] = [];
      while (index < lignes.length) {
        const element = lignes[index].trim().match(/^(?:[-*•]\s+|\d+[.)]\s+)(.+)$/);
        if (!element || /^\d/.test(lignes[index].trim()) !== ordonnee) break;
        items.push(element[1]);
        index += 1;
      }
      const Liste = ordonnee ? "ol" : "ul";
      blocs.push(
        <Liste key={`liste-${index}`} {...(debut ? { start: debut } : {})} className={`${ordonnee ? "list-decimal" : "list-disc"} space-y-1 pl-6`}>
          {items.map((item, itemIndex) => <li key={itemIndex}><TexteEnLigne notationScolaire={notationScolaire} texte={item} /></li>)}
        </Liste>,
      );
      continue;
    }

    const paragraphe = [ligne];
    index += 1;
    while (index < lignes.length) {
      const suivante = lignes[index].trim();
      if (!suivante || /^#{1,3}\s+/.test(suivante) || /^(?:[-*•]\s+|\d+[.)]\s+)/.test(suivante)) break;
      paragraphe.push(suivante);
      index += 1;
    }
    blocs.push(<p key={`paragraphe-${index}`} className="whitespace-pre-line leading-relaxed"><TexteEnLigne notationScolaire={notationScolaire} texte={paragraphe.join("\n")} /></p>);
  }

  return <div className="space-y-3">{blocs}</div>;
}

// Présente les formules et les schémas, puis met en forme les titres et les listes du tuteur.
export default function Contenu({ texte, notationScolaire }: { texte: string; notationScolaire?: boolean }) {
  const morceaux = texte.split(/\[SCHEMA\]([\s\S]*?)\[\/SCHEMA\]/);
  return (
    <>
      {morceaux.map((m, i) =>
        i % 2 === 1 ? (
          <pre
            key={i}
            className="my-3 overflow-x-auto rounded border border-emerald-200 bg-emerald-50 p-3 font-mono text-sm leading-snug"
          >
            {m.trim()}
          </pre>
        ) : (
          <TexteStructure key={i} texte={m} notationScolaire={notationScolaire} />
        )
      )}
    </>
  );
}
