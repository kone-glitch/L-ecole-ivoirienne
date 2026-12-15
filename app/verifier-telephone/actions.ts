"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normaliserTelephone } from "@/lib/telephone";
import { numeroRetenu, oublierNumero, retenirNumero, smsActif, versE164 } from "@/lib/sms";
import { lireSuite } from "./suite";
import { essaiAutorise } from "@/lib/limites";

function vers(etat: string, suite: string | null): never {
  const s = suite ? `&suite=${encodeURIComponent(suite)}` : "";
  redirect(`/verifier-telephone?${etat}${s}`);
}

async function contexte() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: profil } = await supabase.from("profiles").select("role, phone").eq("id", user.id).single();
  if (!profil || (profil.role !== "student" && profil.role !== "parent")) redirect("/");
  return { supabase, user, profil };
}

export async function envoyerCode(formData: FormData) {
  const suite = lireSuite(formData.get("suite"));
  if (!smsActif()) vers("erreur=indisponible", suite);
  const { supabase, user, profil } = await contexte();

  const national = normaliserTelephone(String(formData.get("phone") ?? profil.phone ?? ""));
  if (!national) vers("erreur=numero", suite);

  // Chaque SMS est payant : envois limités par compte et par numéro.
  if (!(await essaiAutorise("smsNumero", user.id)) || !(await essaiAutorise("smsNumero", national!))) {
    vers("erreur=envoi", suite);
  }

  const { error } = await supabase.auth.updateUser({ phone: versE164(national!) });
  if (error) {
    console.error("[verifier-telephone] Envoi du code impossible", error.code);
    vers(error.code === "phone_exists" ? "erreur=pris" : "erreur=envoi", suite);
  }

  await retenirNumero(national!);
  vers("etape=code", suite);
}

export async function confirmerCode(formData: FormData) {
  const suite = lireSuite(formData.get("suite"));
  if (!smsActif()) vers("erreur=indisponible", suite);
  const { supabase, user, profil } = await contexte();

  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  const national = await numeroRetenu();
  if (code.length !== 6 || !national) vers("etape=code&erreur=code", suite);

  const { error } = await supabase.auth.verifyOtp({ phone: versE164(national!), token: code, type: "phone_change" });
  if (error) vers("etape=code&erreur=code", suite);

  await oublierNumero();
  // Le numéro confirmé devient celui du profil (utilisé pour la connexion par numéro).
  if (national !== profil.phone) {
    const { error: erreurProfil } = await createAdminClient().from("profiles").update({ phone: national }).eq("id", user.id);
    if (erreurProfil) console.error("[verifier-telephone] Mise à jour du profil impossible", erreurProfil.code);
  }

  redirect(suite ?? (profil.role === "student" ? "/eleve?telephone=verifie" : "/parent?telephone=verifie"));
}
