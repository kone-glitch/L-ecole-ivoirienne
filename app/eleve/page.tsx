import { redirect } from "next/navigation";
import NeigeNoel from "../NeigeNoel";
import { createClient } from "@/lib/supabase/server";
import { matieresDeClasse } from "@/lib/matieres-classe";
import { parcoursDeClasse } from "@/lib/parcours-scolaire";
import CodeFamille from "./CodeFamille";
import AccueilEleve from "./AccueilEleve";

const nomsCourts: Record<string, string> = {
  "mathématiques": "Maths",
  "sciences de la vie et de la terre": "SVT",
  "histoire-géographie": "Histoire-Géo",
  "philosophie": "Philo",
};
const ordre = ["Maths", "Physique-Chimie", "SVT", "Français", "Histoire-Géo", "Philo", "Anglais"];

export default async function Page({ searchParams }: {
  searchParams: Promise<{ erreur?: string; outil?: string; quota?: string }>;
}) {
  const { erreur, outil, quota } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await supabase.from("profiles")
    .select("full_name, role, level_id, parent_id, family_code").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent");
  if (!moi.level_id) redirect("/candidat");

  const [{ data: niveau }, matieres, { data: revision }] = await Promise.all([
    supabase.from("levels").select("name, code, exam").eq("id", moi.level_id).maybeSingle(),
    matieresDeClasse(moi.level_id),
    supabase.from("conversations").select("id, title").eq("student_id", user.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const rang = (texte: string) => (ordre.findIndex((n) => n.toLowerCase() === texte.toLowerCase()) + 1) || 99;
  const courtes = matieres.map((m) => ({ ...m, court: nomsCourts[m.name.toLowerCase()] || m.name }))
    .sort((a, b) => rang(a.court) - rang(b.court) || a.name.localeCompare(b.name, "fr"));
  const afficherCode = outil === "code-famille" && !moi.parent_id;
  return (
    <main className="lei-accueil-page">
        <NeigeNoel />
      <AccueilEleve niveau={niveau?.name} parcours={parcoursDeClasse(niveau)} prenom={moi.full_name?.trim().split(/\s+/)[0]} matieres={courtes} revision={revision} />
      {erreur && erreur !== "code-famille" ? <p role="alert" className="lei-home-note">{erreur}</p> : null}
      {quota === "atteint" ? <p role="status" className="lei-home-note">Ton crédit du jour est épuisé. Tu peux continuer à réviser dans la bibliothèque.</p> : null}
      {afficherCode ? (
        <section className="student-tool-panel lei-family-panel" aria-label="Code famille">
          <strong>Code famille</strong>
          <CodeFamille code={moi.family_code} erreur={erreur === "code-famille"} />
        </section>
      ) : null}
    </main>
  );
}
