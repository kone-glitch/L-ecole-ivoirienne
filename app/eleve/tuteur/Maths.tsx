import katex from "katex";
import "katex/dist/katex.min.css";

function dessiner(code: string, bloc: boolean): string | null {
  try {
    return katex.renderToString(code, {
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
  const parties = texte.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/);
  return (
    <>
      {parties.map((p, i) => {
        if (i % 2 === 1) {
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
