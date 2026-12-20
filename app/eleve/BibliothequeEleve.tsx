import Link from "next/link";
import { urlFicheTuteur } from "@/lib/fiche-tuteur-lecture";
import { ArrowRight, FileText } from "lucide-react";
import { classerRessources, numeroLeconCanonique, parMatiere, sansNumeroLecon, type ProgrammeLecon, titreLecon } from "@/lib/lecons";
import { nomMatierePC, positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { numerosAffiches, type PositionsMatieres } from "@/lib/ordre-lecons";
import { estTerminaleD, trierGroupesTerminaleD } from "@/lib/programme-terminale-d";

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
  cle_lecon: string | null;
  access_tier: string;
};

type Classe = {
  id: number;
  name: string;
  ressources: Ressource[];
  programmes?: Record<number, ProgrammeLecon[]>;
  positions?: PositionsMatieres;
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

function ListeRessources({
  ressources,
  ressourceId,
  programme = [],
  etiquette,
  sansNumero = false,
}: {
  ressources: Ressource[];
  ressourceId?: string;
  programme?: ProgrammeLecon[];
  etiquette?: string;
  sansNumero?: boolean;
}) {
  return (
    <ul className="student-resource-list">
      {ressources.map((ressource, index) => {
        const numero = numeroLeconCanonique(ressource.lecon_no, ressource.title, ressource.cle_lecon, programme);
        return (
        <li
          key={ressource.id}
          id={`ressource-${ressource.id}`}
          className={`student-resource-row${ressourceId === String(ressource.id) ? " is-selected" : ""}`}
        >
          <span className="student-resource-icon"><FileText size={19} aria-hidden="true" /></span>
          <div className="student-resource-copy">
            {etiquette ? <span className="student-resource-kind">{etiquette} {index + 1}</span> : null}
            <strong>{sansNumero ? ressource.title.replace(/^le[çc]on\s+\d+\s*[:–—-]?\s*/i, "") : titreLecon(numero, ressource.title)}</strong>
            {ressourceId === String(ressource.id) ? (
              <span className="student-resource-selected-label">Ressource choisie</span>
            ) : null}
            <span className="student-resource-meta">
              <span>{TYPES[ressource.type] ?? ressource.type}</span>
              {ressource.exam_year ? <span>{ressource.exam_year}</span> : null}
              {ressource.has_body && ressource.type === "cours" ? (
                <Link href={urlFicheTuteur(String(ressource.id))} prefetch={false} className="student-inline-link" aria-label={`Lire le cours dans le tuteur : ${ressource.title}`}>Lire le cours dans le tuteur</Link>
              ) : ressource.has_body ? (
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
        );
      })}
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

  const nomGroupe = (classe: Classe, r: Ressource) => nomMatierePC(r.matiere, classe.id, r.subject_id, classe.positions?.[Number(r.subject_id)] ?? {}, r.lecon_no);

  return (
    <div className="student-library-groups">
      {classesAvecDocuments.map((classe) => (
        <section key={classe.id} className="student-library-group" aria-labelledby={`niveau-${classe.id}`}>
          <h3 id={`niveau-${classe.id}`}>{classe.name}</h3>
          {(estTerminaleD(classe.name)
            ? trierGroupesTerminaleD(parMatiere(classe.ressources, (r) => nomGroupe(classe, r), (r) => numeroLeconCanonique(r.lecon_no, r.title, r.cle_lecon, classe.programmes?.[Number(r.subject_id)] ?? []), comparerRessources))
            : parMatiere(classe.ressources, (r) => r.matiere, (r) => numeroLeconCanonique(r.lecon_no, r.title, r.cle_lecon, classe.programmes?.[Number(r.subject_id)] ?? []), comparerRessources)
          ).map(([matiere, ressources]) => {
            const programme = classe.programmes?.[Number(ressources[0]?.subject_id)] ?? [];
            const positions = classe.positions?.[Number(ressources[0]?.subject_id)] ?? {};
            const avecOrdre = Object.keys(positions).length > 0;
            const affiches = numerosAffiches(positionsAfficheesPC(classe.id, ressources[0]?.subject_id, positions, ressources[0]?.lecon_no));
            const etiquette = (no: number) => avecOrdre ? (affiches[no] ? `Leçon ${affiches[no]}` : "Complément") : `Leçon ${no}`;
            const classement = classerRessources(ressources, {
              programme, positions,
              numero: (r) => r.lecon_no,
              titre: (r) => r.title,
              type: (r) => r.type,
              cleLecon: (r) => r.cle_lecon,
            });
            return (
              <div key={matiere} className="mt-3">
                <h4 className="font-semibold">{matiere}</h4>
                {classement.lecons.map((lecon) => {
                  const exercices = lecon.ressources.filter((r) => r.type === "exercice");
                  const autres = lecon.ressources.filter((r) => r.type !== "exercice");
                  return (
                    <section key={`lecon-${lecon.numero}`} className="student-library-subgroup" aria-label={`${etiquette(lecon.numero)} en ${matiere}`}>
                      <h5 className="font-semibold">{etiquette(lecon.numero)}{lecon.titre ? ` — ${sansNumeroLecon(lecon.titre)}` : ""}</h5>
                      {autres.length ? <ListeRessources ressources={autres} ressourceId={ressourceId} programme={programme} sansNumero={avecOrdre} /> : null}
                      {exercices.length ? (
                        <div className="mt-2">
                          <h6 className="text-sm font-semibold text-slate-700">Exercices</h6>
                          <ListeRessources ressources={exercices} ressourceId={ressourceId} programme={programme} sansNumero={avecOrdre} etiquette="Exercice" />
                        </div>
                      ) : null}
                    </section>
                  );
                })}
                {classement.sujetsTypeBac.length ? (
                  <section className="student-library-subgroup" aria-label={`Sujets type BAC en ${matiere}`}>
                    <h5 className="font-semibold text-slate-800">Sujets type BAC</h5>
                    <p className="text-sm text-slate-600">Un sujet par leçon, dans l’ordre du programme.</p>
                    {classement.sujetsTypeBac.map((sujet) => (
                      <div key={`bac-${sujet.numero}`} className="mt-2">
                        <h6 className="text-sm font-semibold text-slate-700">{etiquette(sujet.numero)}{sujet.titre ? ` — ${sansNumeroLecon(sujet.titre)}` : ""}</h6>
                        <ListeRessources ressources={sujet.ressources} ressourceId={ressourceId} programme={programme} sansNumero={avecOrdre} etiquette="Sujet type BAC" />
                      </div>
                    ))}
                  </section>
                ) : null}
                {classement.bacGeneral.length ? (
                  <section className="student-library-subgroup" aria-label={`BAC général en ${matiere}`}>
                    <h5 className="font-semibold text-slate-800">BAC général</h5>
                    <p className="text-sm text-slate-600">Sujets transversaux couvrant plusieurs leçons.</p>
                    <ListeRessources ressources={classement.bacGeneral} ressourceId={ressourceId} programme={programme} etiquette="Sujet BAC" />
                  </section>
                ) : null}
                {classement.complements.length ? (
                  <section className="mt-3" aria-label={`Compléments non numérotés en ${matiere}`}>
                    <h5 className="font-semibold text-slate-700">Compléments non numérotés</h5>
                    <p className="text-sm text-slate-600">Ces documents ne sont pas encore rattachés à une leçon du programme.</p>
                    <ListeRessources ressources={classement.complements} ressourceId={ressourceId} programme={programme} />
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

