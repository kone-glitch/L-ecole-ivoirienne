import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { numeroLecon, parMatiere, titreLecon } from "@/lib/lecons";

const TYPES: Record<string, string> = {
  cours: "Cours",
  exercice: "Exercice",
  annale: "Annale",
  corrige: "Corrigé",
  examen_blanc: "Examen blanc",
  fiche: "Fiche",
  programme: "Programme officiel",
};

type Ressource = {
  id: string;
  title: string;
  type: string;
  exam_year: number | null;
  has_body: boolean;
  file_path: string | null;
  level_id: number;
  subject_id?: number | null;
  matiere: string;
  lecon_no: number | null;
};

type Classe = {
  id: number;
  name: string;
  ressources: Ressource[];
};

export default function BibliothequeEleve({
  classes,
  ressourceId,
  filtre = false,
}: {
  classes: Classe[];
  ressourceId?: string;
  filtre?: boolean;
}) {
  const classesAvecDocuments = classes.filter((classe) => classe.ressources.length > 0);

  if (classesAvecDocuments.length === 0) {
    return (
      <p className="student-library-empty">
        {filtre
          ? "Aucun document ne correspond pour l’instant. Essaie une autre matière ou un autre type."
          : "Les cours, documents, annales et corrigés publiés pour ta classe apparaîtront ici."}
      </p>
    );
  }

  return (
    <div className="student-library-groups">
      {classesAvecDocuments.map((classe) => (
        <section key={classe.id} className="student-library-group" aria-labelledby={`niveau-${classe.id}`}>
          <h3 id={`niveau-${classe.id}`}>{classe.name}</h3>
          {parMatiere(classe.ressources, (r) => r.matiere, (r) => numeroLecon(r.lecon_no, r.title)).map(([matiere, ressources]) => (
          <div key={matiere} className="mt-3">
          <h4 className="font-semibold">{matiere}</h4>
          <ul className="student-resource-list">
            {ressources.map((ressource) => (
              <li
                key={ressource.id}
                id={`ressource-${ressource.id}`}
                className={`student-resource-row${ressourceId === String(ressource.id) ? " is-selected" : ""}`}
              >
                <span className="student-resource-icon"><FileText size={19} aria-hidden="true" /></span>
                <div className="student-resource-copy">
                  <strong>{titreLecon(ressource.lecon_no, ressource.title)}</strong>
                  {ressourceId === String(ressource.id) ? (
                    <span className="student-resource-selected-label">Ressource choisie</span>
                  ) : null}
                  <span className="student-resource-meta">
                    <span>{TYPES[ressource.type] ?? ressource.type}</span>
                    {ressource.exam_year ? <span>{ressource.exam_year}</span> : null}
                    {ressource.has_body ? (
                      <Link href={`/eleve/tuteur?fiche=${ressource.id}`} className="student-inline-link" aria-label={`Me l’expliquer : ${ressource.title}`}>Me l’expliquer</Link>
                    ) : null}
                  </span>
                </div>
                {ressource.has_body || ressource.file_path ? (
                  <Link href={`/eleve/cours?id=${ressource.id}`} className="student-resource-open" aria-label={`Ouvrir : ${ressource.title}`}>
                    Ouvrir <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                ) : (
                  <span className="student-usage-label">Bientôt</span>
                )}
              </li>
            ))}
          </ul>
          </div>
          ))}
        </section>
      ))}
    </div>
  );
}
