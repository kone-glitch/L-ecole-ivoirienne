import Maths from "./Maths";

// Schémas dans un cadre à police fixe, formules dessinées par KaTeX
export default function Contenu({ texte }: { texte: string }) {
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
          <Maths key={i} texte={m.replace(/^\n+|\n+$/g, "")} />
        )
      )}
    </>
  );
}
