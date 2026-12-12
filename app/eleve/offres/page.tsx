import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import OffresContenu from "../../OffresContenu";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; info?: string; quota?: string }>;
}) {
  const { erreur, info, quota } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent/offres");

  return <OffresContenu userId={user.id} role="eleve" erreur={erreur} info={info} quotaAtteint={quota === "atteint"} />;
}
