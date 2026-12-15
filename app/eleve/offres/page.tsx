import { redirect } from "next/navigation";
import Link from "next/link";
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

  return <>
    <p className="mx-auto max-w-4xl px-6 pt-6 text-sm"><Link href="/eleve/special" className="font-semibold underline">Voir tous mes abonnements et mes matières renforcées</Link></p>
    <OffresContenu userId={user.id} role="eleve" erreur={erreur} info={info} quotaAtteint={quota === "atteint"} />
  </>;
}
