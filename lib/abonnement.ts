import { createAdminClient } from "@/lib/supabase/admin";

export type Offre = "gratuit" | "standard" | "premium";
export type EtatAbonnement = {
  offre: Offre;
  fin: string | null;
  joursRestants: number | null;
  etat: "gratuit" | "actif" | "bientot" | "expire";
};

const RANG: Record<string, number> = { gratuit: 0, standard: 1, premium: 2 };
const SEUIL_ALERTE_JOURS = 7;

// userId : l'utilisateur connecté (parent ou élève).
// Compte l'abonnement de l'utilisateur ET celui de son parent s'il est lié.
export async function etatAbonnement(userId: string): Promise<EtatAbonnement> {
  const admin = createAdminClient();
  const { data: profil } = await admin
    .from("profiles")
    .select("parent_id")
    .eq("id", userId)
    .single();
  const ids = [userId, profil?.parent_id].filter((x): x is string => Boolean(x));

  const { data } = await admin
    .from("subscriptions")
    .select("tier, starts_at, ends_at")
    .in("parent_id", ids)
    .eq("status", "active");
  const lignes = data ?? [];
  const maintenant = Date.now();
  const t = (d: string) => new Date(d).getTime();

  const actives = lignes.filter((l) => t(l.starts_at) <= maintenant && t(l.ends_at) > maintenant);
  if (actives.length > 0) {
    const offre = actives.reduce((a, b) => (RANG[b.tier] > RANG[a.tier] ? b : a)).tier as Offre;
    const fin = Math.max(
      ...lignes.filter((l) => l.tier === offre && t(l.ends_at) > maintenant).map((l) => t(l.ends_at))
    );
    const jours = Math.ceil((fin - maintenant) / 86400000);
    return {
      offre,
      fin: new Date(fin).toISOString(),
      joursRestants: jours,
      etat: jours <= SEUIL_ALERTE_JOURS ? "bientot" : "actif",
    };
  }
  if (lignes.length > 0) {
    const derniere = Math.max(...lignes.map((l) => t(l.ends_at)));
    return { offre: "gratuit", fin: new Date(derniere).toISOString(), joursRestants: 0, etat: "expire" };
  }
  return { offre: "gratuit", fin: null, joursRestants: null, etat: "gratuit" };
}
