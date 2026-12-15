import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SuiviQuiz from "../../SuiviQuiz";

export default async function Page({ searchParams }: { searchParams: Promise<{ enfant?: string }> }) {
  const { enfant } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role === "student") redirect("/eleve/quiz/resultats");

  // Seuls les enfants liés à ce parent peuvent être choisis, quel que soit le lien ouvert.
  const { data: enfants } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("parent_id", user.id)
    .order("full_name");
  const choisi = enfants?.find((e) => e.id === enfant) ?? enfants?.[0];

  return (
    <main className="mx-auto max-w-3xl">
      <header className="parent-page-heading">
        <div>
          <h1 className="text-2xl font-bold">Résultats aux quiz</h1>
          {choisi ? <p className="mt-1 text-slate-700">{choisi.full_name}</p> : null}
        </div>
        <Link href="/parent" className="parent-button parent-button-secondary">← Retour à l’espace parent</Link>
      </header>
      {enfants && enfants.length > 1 ? (
        <nav className="suivi-enfants" aria-label="Choisir un enfant">
          {enfants.map((e) => (
            <Link key={e.id} href={`/parent/resultats?enfant=${e.id}`} aria-current={e.id === choisi?.id ? "page" : undefined}>
              {e.full_name}
            </Link>
          ))}
        </nav>
      ) : null}
      {choisi ? <SuiviQuiz eleveId={choisi.id} pour="parent" /> : <p className="text-slate-600">Aucun enfant ajouté.</p>}
    </main>
  );
}
