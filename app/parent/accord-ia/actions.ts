"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { VERSION_ACCORD } from "@/lib/ia/accord";

function retour(message: string, ok = false): never {
  revalidatePath("/parent");
  revalidatePath("/parent/accord-ia");
  redirect(`/parent/accord-ia?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function reglerAccord(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const eleveId = String(formData.get("student_id") ?? "");
  const donner = formData.get("choix") === "donner";
  if (!/^[0-9a-f-]{36}$/i.test(eleveId)) retour("Compte élève introuvable.");
  if (donner && (formData.get("responsable") !== "on" || formData.get("texte_lu") !== "on"))
    retour("Coche les deux cases pour donner ton accord.");

  // La base vérifie le rôle parent, le lien avec l'élève et la version du texte.
  const { data, error } = await createAdminClient().rpc("ai_set_parental_consent", {
    p_parent: user.id,
    p_student: eleveId,
    p_granted: donner,
    p_version: Number(formData.get("version")) === VERSION_ACCORD ? VERSION_ACCORD : 0,
  });
  if (error) retour("Ton choix n’a pas pu être enregistré. Réessaie dans un instant.");
  if (data === "version") retour("Le texte a changé. Relis-le avant de donner ton accord.");
  if (data !== "ok") retour("Cet élève n’est pas lié à ton compte.");
  retour(donner ? "Ton accord est enregistré." : "Ton accord est retiré.", true);
}
