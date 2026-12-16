import Link from "next/link";
import { Megaphone, Trophy } from "lucide-react";
import { matieresSpeciales, specialOuvre } from "@/lib/classe-examens";
import { dateLisible, etatExamen } from "@/lib/examens";
import { createAdminClient } from "@/lib/supabase/admin";
import "./quiz/quiz.css";

/** Récompense en cours, et communiqués des examens lancés pour la classe de l'élève, jusqu'à leur fermeture. */
export default async function CommuniqueExamen({ niveauId, userId, offre }: { niveauId: number; userId: string; offre: string }) {
  const admin = createAdminClient();
  // Venu seulement pour une matière : il ne reçoit que les communiqués de celle-ci.
  const speciales = offre !== "premium" ? await matieresSpeciales(userId, "quiz_examens") : { toutes: [], premium: [] };
  const { data: recompense } = await admin
    .from("classement_recompenses")
    .select("offre, jours, fin")
    .eq("student_id", userId)
    .gt("fin", new Date().toISOString())
    .order("fin", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data } = await admin
    .from("quiz")
    .select("id, title, subject_id, offre, ouvre_le, ferme_le, communique")
    .eq("published", true)
    .eq("level_id", niveauId)
    .not("duree_minutes", "is", null)
    .order("ouvre_le");
  const annonces = (data ?? [])
    .filter((e) => etatExamen(e.ouvre_le, e.ferme_le) !== "ferme" && (specialOuvre(speciales, e.subject_id, e.offre) || (offre === "gratuit" ? !speciales.toutes.length : offre === "premium" || e.offre === "standard")))
    .slice(0, 3);
  if (!annonces.length && !recompense) return null;
  return (
    <section className="student-dashboard-extra" aria-label="Communiqués">
      {recompense ? (
        <div className="quiz-reprise examen-annonce">
          <div>
            <p>
              <Trophy size={17} aria-hidden="true" className="examen-cadenas" /> <strong>Bravo, tu as fini premier du classement !</strong>
            </p>
            <p>
              Tu gagnes {recompense.jours} jour{recompense.jours > 1 ? "s" : ""} de l’offre {recompense.offre === "premium" ? "Premium" : "Standard"},
              jusqu’au {dateLisible(recompense.fin)}.
            </p>
          </div>
        </div>
      ) : null}
      {annonces.map((e) => (
        <div key={e.id} className="quiz-reprise examen-annonce">
          <div>
            <p>
              <Megaphone size={17} aria-hidden="true" className="examen-cadenas" /> <strong>{e.title}</strong>
            </p>
            {e.communique ? <p className="examen-annonce-texte">{e.communique}</p> : null}
            <p>
              {etatExamen(e.ouvre_le, e.ferme_le) === "avenir"
                ? `Le sujet s’ouvre le ${dateLisible(e.ouvre_le)}.`
                : `Ouvert jusqu’au ${dateLisible(e.ferme_le)}.`}
            </p>
          </div>
          <Link href={`/eleve/examens/${e.id}`} className="student-button student-button-primary">
            Voir l’examen
          </Link>
        </div>
      ))}
    </section>
  );
}
