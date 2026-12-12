import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import OffresContenu from "../../OffresContenu";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; info?: string; enfant?: string; plan?: string }>;
}) {
  const { erreur, info, enfant, plan } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role === "student") redirect("/eleve/offres");
  if (moi?.role !== "parent") redirect("/admin");

  return <OffresContenu userId={user.id} role="parent" erreur={erreur} info={info} enfant={enfant} plan={plan} />;
}
