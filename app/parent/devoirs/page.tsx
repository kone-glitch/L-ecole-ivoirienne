import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SuiviQuiz from "../../SuiviQuiz";

export default async function Page({ searchParams }: { searchParams: Promise<{ enfant?: string }> }) {
  const { enfant } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion?retour=%2Fparent%2Fdevoirs");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role === "student") redirect("/eleve/quiz");
  if (moi?.role !== "parent") redirect("/parent");

  // L’identifiant de l’URL ne suffit pas : seuls les enfants liés à ce parent sont accessibles.
  const { data: enfants, error } = await supabase.from("profiles")
    .select("id, full_name").eq("parent_id", user.id).eq("role", "student")
    .order("full_name").order("id");
  const choisi = enfants?.find((e) => e.id === enfant) ?? enfants?.[0];

  return (
    <main className="mx-auto max-w-3xl">
      <header className="parent-page-heading">
        <div>
          <h1 className="text-2xl font-bold">Devoirs</h1>
          <p className="mt-1 text-slate-700">{choisi ? choisi.full_name : "Suivi du travail sur L’École Ivoirienne"}</p>
        </div>
        {choisi ? (
          <Link href={{ pathname: "/parent/resultats", query: { enfant: choisi.id } }} className="parent-button parent-button-secondary">Carnet de notes</Link>
        ) : null}
      </header>

      {enfants && enfants.length > 1 ? (
        <nav className="suivi-enfants" aria-label="Choisir un enfant">
          {enfants.map((e) => (
            <Link key={e.id} href={{ pathname: "/parent/devoirs", query: { enfant: e.id } }}
              aria-current={e.id === choisi?.id ? "page" : undefined}>{e.full_name}</Link>
          ))}
        </nav>
      ) : null}

      {error ? <p role="alert">Impossible de charger les profils des enfants. Rechargez la page.</p>
        : choisi ? <SuiviQuiz eleveId={choisi.id} pour="parent" devoirs />
        : <p>Aucun enfant n’est encore lié à votre compte.</p>}
    </main>
  );
}
