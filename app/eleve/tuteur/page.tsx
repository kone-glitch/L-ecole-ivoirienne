import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Download, MessageCirclePlus } from "lucide-react";
import BandeauAbonnement from "../../BandeauAbonnement";
import QuotaUtilise from "../QuotaUtilise";
import { lienWhatsApp } from "@/lib/contact";
import { poserQuestion } from "./actions";
import Contenu from "./Contenu";
import BoutonEnvoyer from "./BoutonEnvoyer";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; erreur?: string; info?: string; quota?: string }>;
}) {
  const { c, erreur, info, quota } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent");

  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [{ data: lim }, { data: usage }] = await Promise.all([
    supabase
      .from("tier_limits")
      .select("can_download, ai_questions_per_day")
      .eq("tier", offre ?? "gratuit")
      .single(),
    supabase
      .from("usage_daily")
      .select("ai_questions")
      .eq("student_id", user.id)
      .eq("day", aujourdhui)
      .maybeSingle(),
  ]);
  const peutTelecharger = Boolean(lim?.can_download);
  const limite = lim?.ai_questions_per_day ?? null;
  const utilisees = usage?.ai_questions ?? 0;
  const quotaAtteint = quota === "atteint" || (limite !== null && utilisees >= limite);

  let messages: { id: string | number; role: string; content: string }[] | null = null;
  if (c) {
    const { data: conversation } = await supabase
      .from("conversations")
      .select("id")
      .eq("id", c)
      .eq("student_id", user.id)
      .maybeSingle();
    if (conversation) {
      const resultat = await supabase
        .from("messages")
        .select("id, role, content")
        .eq("conversation_id", conversation.id)
        .order("created_at");
      messages = resultat.data;
    }
  }

  return (
    <main className="student-tutor-page mx-auto max-w-3xl">
      <header className="student-page-header">
        <div>
          <span className="student-page-eyebrow">Besoin d’aide ?</span>
          <h1 className="font-display text-3xl font-extrabold leading-tight">Ton tuteur</h1>
          <p className="text-sm text-slate-700">Explications, exemples et exercices corrigés, au niveau de ta classe.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {peutTelecharger && c && messages && messages.length > 0 ? (
            <a
              href={`/eleve/tuteur/telecharger?c=${encodeURIComponent(c)}`}
              download
              className="student-button student-button-secondary"
              title="Enregistrer cette conversation sur ton appareil"
            >
              <Download size={17} aria-hidden="true" /> Télécharger
            </a>
          ) : null}
          <Link href="/eleve/tuteur" className="student-button student-button-secondary student-start-over">
            <MessageCirclePlus size={17} aria-hidden="true" /> Nouvelle conversation
          </Link>
        </div>
      </header>

      <BandeauAbonnement userId={user.id} role="eleve" />
      {offre !== "premium" ? (
        <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <div>
            <p className="font-bold">
              {offre === "standard" ? "Passe à Premium pour débloquer toutes les fiches." : "Débloque les fiches Standard et Premium."}
            </p>
            <p className="text-sm text-slate-700">
              Tu peux souscrire toi-même ou demander à ton parent de choisir une offre pour ton compte. L’accès payant s’active après confirmation du paiement.
            </p>
          </div>
          <Link href="/eleve/offres" className="student-button student-button-primary shrink-0">
            {offre === "standard" ? "Voir Premium" : "Choisir un abonnement"}
          </Link>
        </section>
      ) : null}
      {!quotaAtteint && erreur ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p> : null}
      {info ? <p role="status" aria-live="polite" className="mb-4 rounded-xl bg-emerald-50 p-3 text-emerald-700">{info}</p> : null}

      <div className="mb-6 flex flex-col gap-4">
        {messages && messages.length > 0 ? (
          messages.map((m) =>
            m.role === "user" ? (
              <div
                key={m.id}
                className="student-message-user ml-auto max-w-[88%] rounded-2xl rounded-br-md border border-vert-ci/25 bg-vert-ci/10 p-4 leading-relaxed"
              >
                <Contenu texte={m.content} />
              </div>
            ) : (
              <div
                key={m.id}
                className="student-message-assistant mr-auto w-full max-w-[96%] rounded-2xl rounded-bl-md border border-white/80 bg-white/80 p-4 leading-relaxed"
              >
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-orange-700">Tuteur</p>
                <Contenu texte={m.content} />
                <div className="mt-3 border-t border-slate-200 pt-2 text-xs">
                  {peutTelecharger ? (
                    <Link href={`/eleve/tuteur/reponse?m=${m.id}`} target="_blank" className="student-answer-download">
                      Télécharger cette réponse (PDF)
                    </Link>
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

      {quotaAtteint ? (
        <section className="verre-fort flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" role="status">
          <div>
            <p className="font-bold">Tu as atteint ton quota quotidien du tuteur.</p>
            <p className="text-sm text-slate-600">Consulte les abonnements pour voir les formules disponibles.</p>
          </div>
          <Link href="/eleve/offres?quota=atteint" className="student-button student-button-primary shrink-0">
            Voir les abonnements
          </Link>
        </section>
      ) : (
        <form action={poserQuestion} className="student-composer verre-fort sticky bottom-3 flex flex-col gap-3 p-3">
          <input type="hidden" name="c" value={c ?? ""} />
          <label htmlFor="student-question" className="sr-only">
            Ta question ou ta réponse à l’exercice
          </label>
          <textarea
            id="student-question"
            name="question"
            rows={2}
            maxLength={600}
            required
            placeholder="Écris ta question ou ta réponse à l'exercice..."
            className="student-composer-input w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3"
          />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <QuotaUtilise utilisees={utilisees} limite={limite} />
              <p className="mt-2 text-xs text-slate-600">
                Tu parles à une intelligence artificielle, pas à une personne. Elle peut se tromper et répond
                seulement aux questions de cours. N’écris pas ton nom, ton adresse ou ton numéro.{" "}
                <a
                  href={lienWhatsApp("Bonjour, je veux signaler une réponse du tuteur sur L’École Ivoirienne.")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                >
                  Signaler une réponse
                </a>
              </p>
            </div>
            <BoutonEnvoyer />
          </div>
        </form>
      )}
    </main>
  );
}
