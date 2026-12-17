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
  access_tier: string;
};

type Classe = {
  id: number;
  name: string;
  ressources: Ressource[];
};

const RANG_TYPE: Record<string, number> = {
  cours: 0,
  fiche: 1,
  exercice: 2,
  annale: 3,
  corrige: 4,
  examen_blanc: 5,
  programme: 6,
};
const RANG_OFFRE: Record<string, number> = { gratuit: 0, standard: 1, premium: 2 };

/** À numéro égal, l'ordre reste stable même si les documents ont été importés à des dates différentes. */
const comparerRessources = (a: Ressource, b: Ressource) =>
  (RANG_TYPE[a.type] ?? 99) - (RANG_TYPE[b.type] ?? 99)
  || (RANG_OFFRE[a.access_tier] ?? 99) - (RANG_OFFRE[b.access_tier] ?? 99)
  || a.title.localeCompare(b.title, "fr")
  || a.id.localeCompare(b.id);

function ListeRessources({ ressources, ressourceId }: { ressources: Ressource[]; ressourceId?: string }) {
  return (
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
  );
}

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
          {parMatiere(classe.ressources, (r) => r.matiere, (r) => numeroLecon(r.lecon_no, r.title), comparerRessources).map(([matiere, ressources]) => {
            const numerotees = ressources.filter((r) => numeroLecon(r.lecon_no, r.title) !== null);
            const complements = ressources.filter((r) => numeroLecon(r.lecon_no, r.title) === null);
            return (
              <div key={matiere} className="mt-3">
                <h4 className="font-semibold">{matiere}</h4>
                {numerotees.length ? <ListeRessources ressources={numerotees} ressourceId={ressourceId} /> : null}
                {complements.length ? (
                  <section className="mt-3" aria-label={`Compléments non numérotés en ${matiere}`}>
                    <h5 className="font-semibold text-slate-700">Compléments non numérotés</h5>
                    <p className="text-sm text-slate-600">Ces documents ne sont pas encore rattachés à une leçon du programme.</p>
                    <ListeRessources ressources={complements} ressourceId={ressourceId} />
                  </section>
                ) : null}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
