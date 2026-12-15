import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

const CLE_AFFICHAGE = "site_reviews_dashboard_visible";

export async function obtenirResumeAvis() {
  const admin = createAdminClient();
  const { data: reglage } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", CLE_AFFICHAGE)
    .maybeSingle();

  const visible = reglage?.value !== false && reglage?.value !== "false";
  if (!visible) {
    return { visible: false, totalEtoiles: 0, nombreAvis: 0 };
  }

  const { data, error } = await admin.rpc("admin_site_review_stats");
  const statistiques = Array.isArray(data) ? data[0] : null;

  const nombreAvis = error ? 0 : Number(statistiques?.review_count ?? 0);
  // Un compteur à zéro (ou indisponible) donne une mauvaise image : on ne l'affiche pas.
  if (!Number.isFinite(nombreAvis) || nombreAvis <= 0) {
    return { visible: false, totalEtoiles: 0, nombreAvis: 0 };
  }

  return {
    visible: true,
    totalEtoiles: Number(statistiques?.total_stars ?? 0),
    nombreAvis,
  };
}
