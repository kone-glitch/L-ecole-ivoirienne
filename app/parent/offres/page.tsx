import Link from "next/link";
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

  const unitaires = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(enfant ?? "")
    ? `/parent/examens?enfant=${enfant}` : "/parent/examens";
  return <>
    <p className="mx-auto mb-3 max-w-3xl">
      <Link className="parent-button parent-button-secondary" href={unitaires}>Régler un grand examen à l’unité</Link>
    </p>
    <OffresContenu userId={user.id} role="parent" erreur={erreur} info={info} enfant={enfant} plan={plan} />
  </>;
}
