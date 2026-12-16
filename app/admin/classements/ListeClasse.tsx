import { fichierExcel, moyenneMatiere, rangLisible, type Classement, type Coefs, type NotesMatiere } from "@/lib/classement";
import { matieresSuivies, suitLaMatiere, type EleveInscrit } from "@/lib/classe-examens";
import type { Matiere } from "@/lib/matieres-classe";
import { createAdminClient } from "@/lib/supabase/admin";
import TableauNotes, { type ColonneNotes, type LigneNotes } from "./TableauNotes";

const arrondi = (n: number) => Math.round(n * 100) / 100;
const nombre = (n: number | null) => (n === null ? "–" : n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }));

function inscription(e: EleveInscrit, matieres: Matiere[]) {
  if (e.offre !== "gratuit") return e.offre === "premium" ? "Général, Premium" : "Général, Standard";
  if (e.special) return `Spécial : ${e.special}`;
  const choisies = matieres.filter((m) => e.choisies.includes(m.id)).map((m) => m.name);
  return choisies.length ? `Spécial : ${choisies.join(", ")} (non payé)` : "Gratuit";
}

/** Une ligne par élève, une colonne par matière. Croix : l'élève n'est pas inscrit dans cette matière. */
export default async function ListeClasse({
  classe,
  eleves,
  notes,
  general,
  matieres,
  coefs,
  modifiable,
}: {
  classe: { id: number; name: string };
  eleves: EleveInscrit[];
  notes: NotesMatiere[];
  general: Classement;
  matieres: Matiere[];
  coefs: Coefs;
  modifiable: boolean;
}) {
  const admin = createAdminClient();
  const { data: lances } = await admin
    .from("quiz")
    .select("id, title, subject_id, offre, ouvre_le, classement_le")
    .eq("giga", true)
    .eq("level_id", classe.id)
    .lte("ouvre_le", new Date().toISOString())
    .order("ouvre_le", { ascending: false });
  // Une seule case par matière : celle du giga examen le plus récent.
  const gigas = matieres.flatMap((m) => lances?.find((g) => g.subject_id === m.id) ?? []);
  const saisies = new Map<string, string>();
  await Promise.all(
    gigas.map(async (g) => {
      const { data } = await admin.from("quiz_attempts").select("student_id, score").eq("quiz_id", g.id).eq("examen", true).gte("created_at", g.ouvre_le);
      for (const n of data ?? []) saisies.set(`${g.id}-${n.student_id}`, String(Number(n.score)).replace(".", ","));
    }),
  );

  const colonnes: ColonneNotes[] = matieres.map((m) => {
    const g = gigas.find((x) => x.subject_id === m.id);
    return { id: m.id, nom: m.name, giga: g ? { id: g.id, titre: g.title, envoye: Boolean(g.classement_le) } : null };
  });
  const valeurs = (e: EleveInscrit) =>
    matieres.map((m) => {
      const n = notes.find((x) => x.eleveId === e.eleveId && x.matiere === m.name);
      const v = n ? moyenneMatiere(n, coefs) : null;
      return v === null ? null : arrondi(v);
    });
  const lignes: LigneNotes[] = eleves.map((e) => {
    const suivies = matieresSuivies(e);
    const moyennes = valeurs(e);
    const rang = general.lignes.find((l) => l.eleveId === e.eleveId);
    return {
      id: e.eleveId,
      nom: e.nom,
      inscription: inscription(e, matieres),
      cases: matieres.map((m, i) => {
        const g = gigas.find((x) => x.subject_id === m.id);
        const saisie = g ? (saisies.get(`${g.id}-${e.eleveId}`) ?? "") : "";
        return {
          suit: suivies === null || suivies.includes(m.id) || moyennes[i] !== null,
          moyenne: moyennes[i] === null ? null : nombre(moyennes[i]),
          // Un sujet Premium ne se note pas pour un élève Standard, sauf note déjà saisie.
          saisie: g && (saisie || e.offre === "gratuit" || suitLaMatiere(e, m.id, g.offre)) ? saisie : null,
        };
      }),
      moyenne: nombre(rang?.moyenne ?? null),
      rang: rang ? rangLisible(rang.rang, rang.exAequo) : "–",
    };
  });
  const excel = fichierExcel([
    ["N°", "Nom", "Classe", "Inscription", ...matieres.map((m) => m.name), "Moyenne /20", "Rang"],
    ...eleves.map((e, i) => {
      const rang = general.lignes.find((l) => l.eleveId === e.eleveId);
      const moyennes = valeurs(e);
      return [
        i + 1, e.nom, e.classe, inscription(e, matieres),
        ...moyennes.map((v, j) => (v !== null ? v : lignes[i].cases[j].suit ? "" : "X")),
        rang?.moyenne ?? "", rang?.rang ?? "",
      ];
    }),
  ]);

  return (
    <section className="mb-10">
      <h2 className="mb-2 text-lg font-semibold">Tableau de notes, {classe.name}</h2>
      <p className="mb-3 text-sm text-slate-600">
        {eleves.length} élève(s). <strong>✗</strong> : l’élève n’est pas inscrit dans cette matière. Les quiz et les examens faits sur la
        plateforme se notent tout seuls. Une case à remplir apparaît dès qu’un giga examen est ouvert dans la matière.
      </p>
      {lignes.length ? (
        <>
          <TableauNotes colonnes={colonnes} lignes={lignes} modifiable={modifiable} />
          <a
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(excel)}`}
            download={`classe-${classe.name.replace(/[^\p{L}\p{N}]+/gu, "-")}.csv`}
            className="mt-3 inline-block rounded bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700"
          >
            Télécharger le tableau (Excel)
          </a>
        </>
      ) : null}
    </section>
  );
}
