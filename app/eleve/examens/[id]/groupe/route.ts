import { redirect } from "next/navigation";
import { etatExamen } from "@/lib/examens";
import { createAdminClient } from "@/lib/supabase/admin";
import { accesSujetExamen } from "@/lib/paiement-examens";
import { accesQuiz } from "../../../quiz/acces";

export const dynamic = "force-dynamic";

// Le bouton passe par ici : même sur une page ouverte depuis longtemps, l'élève va vers le dernier lien enregistré.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { niveauId, userId }] = await Promise.all([params, accesQuiz()]);
  const ferme = "/eleve/examens?erreur=ferme";
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect(ferme);
  if (!(await accesSujetExamen(userId, id))) redirect(ferme);
  const { data } = await createAdminClient()
    .from("quiz")
    .select("subject_id, offre, ouvre_le, ferme_le, lien_groupe")
    .eq("id", id)
    .eq("published", true)
    .eq("giga", true)
    .eq("level_id", niveauId ?? 0)
    .maybeSingle();
  if (!data?.lien_groupe || etatExamen(data.ouvre_le, data.ferme_le) !== "ouvert") redirect(ferme);
  redirect(data.lien_groupe);
}
