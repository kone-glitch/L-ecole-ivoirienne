import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { avatarTuteur } from "@/lib/tuteurs";

/** Réutilise le profil du tuteur scolaire sans modifier son attribution. */
export async function identiteTuteur() {
  const admin = createAdminClient();
  const tuteurAvecAvatar = await admin
    .from("ai_agents")
    .select("name, role_title, avatar_key")
    .eq("id", "athena")
    .maybeSingle();
  const tuteurLecture = tuteurAvecAvatar.error?.code === "42703"
    ? await admin.from("ai_agents").select("name, role_title").eq("id", "athena").maybeSingle()
    : tuteurAvecAvatar;
  return {
    nom: tuteurLecture.data?.name || "ATHENA",
    fonction: tuteurLecture.data?.role_title || "Enseignement scolaire général",
    avatar: avatarTuteur((tuteurLecture.data as { avatar_key?: string | null } | null)?.avatar_key),
  };
}
