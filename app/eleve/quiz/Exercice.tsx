import Maths from "../tuteur/Maths";

/** Titre (première ligne) et énoncé commun d'un exercice. */
export default function Exercice({ texte, points }: { texte: string; points: number }) {
  const [titre, ...enonce] = texte.split("\n");
  return (
    <section className="examen-exercice">
      <h2>
        <Maths texte={titre} /> ({points.toLocaleString("fr-FR")} point{points >= 2 ? "s" : ""})
      </h2>
      {enonce.length ? (
        <p>
          <Maths texte={enonce.join("\n").trim()} />
        </p>
      ) : null}
    </section>
  );
}
