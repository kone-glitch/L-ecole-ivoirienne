"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function marquerLus(ids: unknown) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user || !Array.isArray(ids)) return;
  const valides = ids.filter((i): i is string => typeof i === "string" && /^[0-9a-f-]{36}$/i.test(i)).slice(0, 100);
  if (!valides.length) return;
  // Le filtre sur user_id empêche de toucher aux messages d'un autre compte.
  await createAdminClient().from("boite_messages").update({ lu_le: new Date().toISOString() }).eq("user_id", user.id).is("lu_le", null).in("id", valides);
}
