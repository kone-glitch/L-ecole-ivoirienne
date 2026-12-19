import katex from "katex";
import "katex/dist/katex.min.css";
import { fractionsDansFormule, fractionsExplicites } from "@/lib/fractions-explicites";

function dessiner(code: string, bloc: boolean): string | null {
  try {
    return katex.renderToString(fractionsDansFormule(code), {
      displayMode: bloc,
      throwOnError: false,
      strict: "ignore",
      trust: false,
    });
  } catch {
    return null;
  }
}

export default function Maths({ texte }: { texte: string }) {
  const delimiteurs = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/;
  const parties = texte.split(delimiteurs).flatMap((texte, index) =>
    index % 2 ? [{ texte, formule: true }] :
      fractionsExplicites(texte).split(delimiteurs).map((texte, index) => ({ texte, formule: Boolean(index % 2) })),
  );
  return (
    <>
      {parties.map(({ texte: p, formule }, i) => {
        if (formule) {
          const bloc = p.startsWith("$$");
          const code = bloc ? p.slice(2, -2) : p.slice(1, -1);
          const html = dessiner(code.trim(), bloc);
          if (html) return <span key={i} className={bloc ? "lei-math-scroll lei-math-scroll-block" : "lei-math-scroll"} dangerouslySetInnerHTML={{ __html: html }} />;
        }
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}
