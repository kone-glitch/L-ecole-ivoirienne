import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { listerConcours } from "@/lib/concours";
import { nomPrepa } from "@/lib/concours/regles";
import { construireCatalogue, type CatalogueClair } from "./clair-regles";

/** Lu en direct dans la base : une classe ou une préparation ajoutée apparaît sans autre action. */
export async function lireCatalogueClair(): Promise<CatalogueClair | null> {
  const admin = createAdminClient();
  const [classes, matieres, liens, concours, matieresConcours, limites, special] = await Promise.all([
    admin.from("levels").select("id, code, name, cycle, exam, is_open").order("position").order("id"),
    admin.from("subjects").select("id, slug, name").order("name"),
    admin.from("level_subjects").select("level_id, subject_id"),
    listerConcours(),
    admin.from("concours_matieres").select("concours_id, subject_id"),
    admin.from("tier_limits").select("tier, can_download"),
    admin.from("special_config").select("vente_ouverte, telechargements").maybeSingle(),
  ]);
  // Tout ou rien : un catalogue incomplet ferait croire à une fermeture.
  if (classes.error || matieres.error || liens.error || !concours || matieresConcours.error || limites.error || special.error) return null;
  return construireCatalogue(
    {
      classes: classes.data,
      matieres: matieres.data,
      liens: liens.data,
      preparations: concours.map((c) => ({
        id: c.id,
        slug: c.slug,
        nom: nomPrepa(c),
        domaine: c.categorie?.nom ?? null,
        niveau: c.niveau,
        disponible: c.disponible,
        programme: c.programme_url ?? c.source_url,
        specialites: c.specialites.map((s) => s.nom),
      })),
      matieresConcours: matieresConcours.data,
      limites: limites.data,
      specialOuvert: Boolean(special.data?.vente_ouverte),
      specialTelechargement: Boolean(special.data?.telechargements),
    },
    new Date().toISOString(),
  );
}
