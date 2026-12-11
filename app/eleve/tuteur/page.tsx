import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import BandeauAbonnement from "../../BandeauAbonnement";
import { poserQuestion } from "./actions";
import Contenu from "./Contenu";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; erreur?: string; info?: string }>;
}) {
  const { c, erreur, info } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent");

  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const { data: lim } = await supabase
    .from("tier_limits")
    .select("can_download")
    .eq("tier", offre ?? "gratuit")
    .single();
  const peutTelecharger = Boolean(lim?.can_download);

  const { data: messages } = c
    ? await supabase
        .from("messages")
        .select("id, role, content")
        .eq("conversation_id", c)
        .order("created_at")
    : { data: null };

  return (
    <main className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold leading-tight">Ton tuteur</h1>
          <p className="text-sm text-slate-700">Explications, exemples et exercices corrigés, au niveau de ta classe.</p>
        </div>
        <a href="/eleve/tuteur" className="btn btn-verre">Nouvelle conversation</a>
      </div>

      <BandeauAbonnement userId={user.id} role="eleve" />
      {erreur ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p> : null}
      {info ? <p className="mb-4 rounded-xl bg-emerald-50 p-3 text-emerald-700">{info}</p> : null}

      <div className="mb-6 flex flex-col gap-4">
        {messages && messages.length > 0 ? (
          messages.map((m) =>
            m.role === "user" ? (
              <div
                key={m.id}
                className="ml-auto max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-vert-ci/25 bg-vert-ci/10 p-4 leading-relaxed"
              >
                <Contenu texte={m.content} />
              </div>
            ) : (
              <div
                key={m.id}
                className="mr-auto w-full max-w-[96%] whitespace-pre-wrap rounded-2xl rounded-bl-md border border-white/80 bg-white/80 p-4 leading-relaxed"
              >
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-orange-700">Tuteur</p>
                <Contenu texte={m.content} />
                <div className="mt-3 border-t border-slate-200 pt-2 text-xs">
                  {peutTelecharger ? (
                    <a href={`/eleve/tuteur/reponse?m=${m.id}`} target="_blank" className="font-bold text-vert-ci underline">
                      Télécharger cette réponse (PDF)
                    </a>
                  ) : (
                    <span className="text-slate-600">Téléchargement : offre Standard ou Premium</span>
                  )}
                </div>
              </div>
            )
          )
        ) : (
          <div className="verre p-6">
            <p className="font-bold">Par quoi veux-tu commencer ?</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
              <li>Demande une explication : « Explique-moi le théorème de Thalès ».</li>
              <li>Recopie un exercice que tu n'arrives pas à faire.</li>
              <li>Réponds à l'exercice proposé : le tuteur le corrige.</li>
            </ul>
          </div>
        )}
      </div>

      <form action={poserQuestion} className="verre-fort sticky bottom-3 flex flex-col gap-3 p-3">
        <input type="hidden" name="c" value={c ?? ""} />
        <textarea
          name="question"
          rows={2}
          maxLength={600}
          required
          placeholder="Écris ta question ou ta réponse à l'exercice..."
          className="w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3"
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Réponse générée par une intelligence artificielle. En cas de doute, confirme avec ton enseignant.
          </p>
          <button className="btn btn-primaire shrink-0">Envoyer</button>
        </div>
      </form>
    </main>
  );
}
