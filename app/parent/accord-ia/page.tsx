import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { TEXTE_ACCORD, VERSION_ACCORD } from "@/lib/ia/accord";
import { reglerAccord } from "./actions";

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  const { erreur, ok } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (moi?.role !== "parent") redirect(moi?.role === "student" ? "/eleve" : "/connexion");

  const { data: reglage } = await createAdminClient()
    .from("ai_budget_control")
    .select("parental_consent_required")
    .maybeSingle();
  if (!reglage?.parental_consent_required) redirect("/parent");

  const { data: enfants } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("parent_id", user.id)
    .eq("role", "student")
    .order("full_name");
  const { data: accords, error } = await createAdminClient()
    .from("ai_parental_consents")
    .select("student_id, version, granted_at")
    .eq("parent_id", user.id)
    .is("revoked_at", null);

  return (
    <main className="parent-history-page mx-auto max-w-2xl px-6 py-10">
      <header className="parent-page-heading">
        <div>
          <Link href="/parent" className="parent-button parent-button-secondary">
            <ArrowLeft size={16} aria-hidden="true" /> Retour à mon espace
          </Link>
          <h1>Accord pour le tuteur IA</h1>
        </div>
      </header>

      {erreur ? <p role="alert" className="parent-notice parent-notice-error">{erreur}</p> : null}
      {ok ? <p role="status" className="parent-notice parent-notice-success">{ok}</p> : null}

      {error ? (
        <p className="parent-notice parent-notice-error">
          Cette page est momentanément indisponible. Réessaie un peu plus tard.
        </p>
      ) : (
        <>
          <section className="parent-form-card mb-6" aria-labelledby="accord-texte">
            <h2 id="accord-texte" className="flex items-center gap-2 font-bold">
              <ShieldCheck size={18} aria-hidden="true" /> Ce que tu acceptes
            </h2>
            <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed">
              {TEXTE_ACCORD.map((ligne) => <li key={ligne}>{ligne}</li>)}
            </ul>
          </section>

          {!enfants?.length ? (
            <p className="text-sm">
              Aucun enfant n’est lié à ton compte. <Link href="/parent" className="font-bold underline">Ajoute ou lie un enfant</Link> d’abord.
            </p>
          ) : null}

          {(enfants ?? []).map((enfant) => {
            const accord = (accords ?? []).find((a) => a.student_id === enfant.id && a.version === VERSION_ACCORD);
            return (
              <section key={enfant.id} className="parent-form-card mb-6" aria-label={`Accord pour ${enfant.full_name}`}>
                <h2 className="font-bold">{enfant.full_name}</h2>
                <form action={reglerAccord} className="mt-3 grid gap-3">
                  <input type="hidden" name="student_id" value={enfant.id} />
                  <input type="hidden" name="version" value={VERSION_ACCORD} />
                  {accord ? (
                    <>
                      <input type="hidden" name="choix" value="retirer" />
                      <p className="text-sm">
                        Accord donné le{" "}
                        {new Date(accord.granted_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}.
                      </p>
                      <button className="parent-button parent-button-secondary justify-self-start">Retirer mon accord</button>
                    </>
                  ) : (
                    <>
                      <input type="hidden" name="choix" value="donner" />
                      <label className="!flex items-start gap-3 text-sm">
                        <input type="checkbox" name="responsable" required className="!mt-0.5 !h-4 !min-h-0 !w-4 shrink-0" />
                        <span>Je suis le parent ou le tuteur légal de {enfant.full_name}, qui a 13 ans ou plus.</span>
                      </label>
                      <label className="!flex items-start gap-3 text-sm">
                        <input type="checkbox" name="texte_lu" required className="!mt-0.5 !h-4 !min-h-0 !w-4 shrink-0" />
                        <span>J’ai lu le texte ci-dessus et j’accepte que {enfant.full_name} utilise les tuteurs LEI.</span>
                      </label>
                      <button className="parent-button parent-button-primary justify-self-start">Donner mon accord</button>
                    </>
                  )}
                </form>
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}
