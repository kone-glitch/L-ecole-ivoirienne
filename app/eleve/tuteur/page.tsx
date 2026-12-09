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

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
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
    <main className="mx-auto max-w-2xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between text-sm">
        <a href="/eleve" className="text-slate-600 underline">← Bibliothèque</a>
        <div className="flex gap-4">
          <a href="/eleve/historique" className="text-slate-600 underline">Mes conversations</a>
          <a href="/eleve/tuteur" className="text-emerald-700 underline">Nouvelle conversation</a>
        </div>
      </div>
      <h1 className="mb-6 text-2xl font-bold">Ton tuteur IA</h1>

      <BandeauAbonnement userId={user.id} role="eleve" />
      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {info && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{info}</p>}

      <div className="mb-6 flex flex-col gap-3">
        {messages && messages.length > 0 ? (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg p-4 leading-relaxed ${m.role === "user" ? "ml-8 whitespace-pre-wrap bg-emerald-50" : "mr-8 whitespace-pre-wrap border bg-white"}`}
            >
              <Contenu texte={m.content} />
              {m.role === "assistant" && (
                <div className="mt-3 border-t pt-2 text-xs">
                  {peutTelecharger ? (
                    <a href={`/eleve/tuteur/reponse?m=${m.id}`} target="_blank" className="font-semibold text-emerald-700 underline">
                      Télécharger cette réponse (PDF)
                    </a>
                  ) : (
                    <span className="text-slate-500">Téléchargement : offre Standard ou Premium</span>
                  )}
                </div>
              )}
            </div>
          ))
        ) : (
          <p className="text-slate-600">
            Pose une question sur ton cours. Je t'explique avec des exemples, puis je te donne un exercice.
          </p>
        )}
      </div>

      <form action={poserQuestion} className="flex flex-col gap-3">
        <input type="hidden" name="c" value={c ?? ""} />
        <textarea name="question" rows={3} maxLength={600} required placeholder="Écris ta question ou ta réponse à l'exercice..." className="rounded border p-3" />
        <button className="rounded-lg bg-emerald-600 p-3 font-semibold text-white hover:bg-emerald-700">
          Envoyer
        </button>
      </form>
      <p className="mt-3 text-xs text-slate-500">
        l'ecole ivoirienne le meilleur endroit pour apprendre a votre rythme ; en cas de doute contacter nous sur whatsapp 0554793915
      </p>
    </main>
  );
}


