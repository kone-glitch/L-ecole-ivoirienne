"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useId, useState } from "react";

type Matiere = { id: number; name: string; court: string };

export default function MatieresAccueil({ matieres }: { matieres: Matiere[] }) {
  const [active, choisir] = useState<number | null>(matieres[0]?.id ?? null);
  const matiere = matieres.find((m) => m.id === active);
  const titre = useId();
  if (!matieres.length) return null;
  return (
    <section className="lei-home-section lei-home-matieres" aria-labelledby={titre}>
      <h2 id={titre}>Mes matières</h2>
      <div className="lei-subject-rail" role="group" aria-label="Filtrer par matière">
        {matieres.map((m) => (
          <button key={m.id} type="button" onClick={() => choisir(m.id)} aria-pressed={m.id === active}>
            {m.court}
          </button>
        ))}
      </div>
      {matiere ? (
        <Link className="lei-home-inline" href={"/eleve/bibliotheque?matiere=" + matiere.id}>
          Voir les fiches : {matiere.court} <ArrowRight size={17} aria-hidden="true" />
        </Link>
      ) : null}
    </section>
  );
}
