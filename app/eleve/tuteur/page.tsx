import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { conversionAffichage, texteEquivalences, totalTokensMesures } from "@/lib/tokens-tuteur";
import Link from "next/link";
import { Download, MessageCirclePlus } from "lucide-react";
import PortefeuilleTokens from "./PortefeuilleTokens";
import { lirePortefeuilleTuteur } from "@/lib/portefeuille-tuteur";
import QuotaUtilise from "../QuotaUtilise";
import { poserQuestion } from "./actions";
import Contenu from "./Contenu";
import BoutonEnvoyer from "./BoutonEnvoyer";
import AvatarTuteur from "./AvatarTuteur";
import LogoEcoleChat from "./LogoEcoleChat";
import { identiteTuteur } from "@/lib/identite-tuteur";
import { estReponseCourtoise } from "@/lib/ia/courtoisie";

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

  const { data: moi } = await supabase.from("profiles").select("role, level_id").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent");

  const tuteur = await identiteTuteur();

  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const aujourdhui = new Date().toISOString().slice(0, 10);
  // Abidjan reste à UTC+0. Le compte vient de la session, jamais de l'URL.
  const debutJour = `${aujourdhui}T00:00:00.000Z`;
  const finJour = new Date(Date.parse(debutJour) + 86_400_000).toISOString();
  const admin = createAdminClient();
  const [{ data: lim }, { data: usage }, tokens, affichage, portefeuille, niveau] = await Promise.all([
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
    admin.from("ai_usage")
      .select("input_tokens, output_tokens", { count: "exact" })
      .eq("user_id", user.id)
      .eq("envelope", "pedagogie")
      .in("status", ["settled", "assumed"])
      .gte("created_at", debutJour)
      .lt("created_at", finJour)
      .limit(1000),
    admin.from("ai_display_settings").select("*").eq("singleton", true).maybeSingle(),
    lirePortefeuilleTuteur(user.id),
    moi.level_id ? supabase.from("levels").select("name").eq("id", moi.level_id).maybeSingle() : null,
  ]);
  const totalTokens = tokens.error ? null : totalTokensMesures(tokens.data, tokens.count);
  const nombre = new Intl.NumberFormat("fr-CI");
  const nombreTokens = totalTokens === null ? null : nombre.format(totalTokens);
  const conversion = conversionAffichage(affichage.error ? null : affichage.data);
  const equivalents = texteEquivalences(totalTokens, conversion);
  const equivalentsPortefeuille = portefeuille.statut === "actif" ? texteEquivalences(portefeuille.consommes, conversion) : null;
  const peutTelecharger = Boolean(lim?.can_download);
  const limite = lim?.ai_questions_per_day ?? null;
  const utilisees = usage?.ai_questions ?? 0;
  const quotaAtteint = portefeuille.statut === "actif" ? portefeuille.solde === 0
    : portefeuille.statut === "ancien" && (quota === "atteint" || (limite !== null && utilisees >= limite));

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

  const conversationCommencee = Boolean(messages?.length);

  return (
    <main className={`student-tutor-page mx-auto max-w-3xl${conversationCommencee ? " student-chat-in-progress" : ""}`}>
      <div className="student-chat-brand-heading student-tutor-brand-heading">
        <div>
          {portefeuille.statut !== "ancien" ? (
            <PortefeuilleTokens solde={portefeuille.statut === "actif" ? portefeuille.solde : null} plafond={portefeuille.statut === "actif" ? portefeuille.plafond : null}
              detail={portefeuille.statut === "actif" ? `Renouvelé à minuit, heure d’Abidjan${equivalentsPortefeuille === null ? "" : ` · Consommés : ${equivalentsPortefeuille}`}` : undefined} />
          ) : <p className="inline-flex w-fit flex-wrap items-baseline gap-x-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            aria-live="polite">
            <span>Tokens mesurés aujourd’hui</span>
            <strong className="tabular-nums text-emerald-900">{nombreTokens ?? "Indisponible"}</strong>
            {equivalents !== null ? <span>{equivalents}</span> : null}
            <span className="text-xs text-slate-600">Sans effet sur ton quota de questions</span>
          </p>}
        </div>
        <LogoEcoleChat />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {c && messages && messages.length > 0 ? (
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

      {!quotaAtteint && erreur ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p> : null}

      {conversationCommencee || quotaAtteint ? <h1 className="sr-only">Ton tuteur</h1> : null}

      {conversationCommencee && messages ? (
        <div className="mb-6 flex flex-col gap-4" aria-label="Conversation avec le tuteur">
          {messages.map((m) =>
            m.role === "user" ? (
              <div
                key={m.id}
                className="student-message-user ml-auto max-w-[88%] rounded-2xl rounded-br-md border border-vert-ci/25 bg-vert-ci/10 p-4 leading-relaxed"
              >
                <p className="student-message-label student-message-label-user">Toi</p>
                <Contenu texte={m.content} />
              </div>
            ) : (
              <div key={m.id} className="student-message-assistant-row">
                <AvatarTuteur nom={tuteur.nom} src={tuteur.avatar} className="student-message-avatar" />
                <div className="student-message-assistant mr-auto w-full max-w-[96%] rounded-2xl rounded-bl-md border border-white/80 bg-white/80 p-4 leading-relaxed">
                  <p className="student-message-label student-message-label-assistant">{tuteur.nom}</p>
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
              </div>
            )
          )}
        </div>
      ) : null}

      {estReponseCourtoise(info) ? (
        <div className="student-message-assistant-row mb-4" role="status" aria-live="polite">
          <AvatarTuteur nom={tuteur.nom} src={tuteur.avatar} className="student-message-avatar" />
          <div className="student-message-assistant mr-auto rounded-2xl rounded-bl-md border border-white/80 bg-white/80 p-4">
            <p className="student-message-label student-message-label-assistant">{tuteur.nom}</p>
            <p>{info}</p>
          </div>
        </div>
      ) : null}

      {quotaAtteint ? (
        <section className="verre-fort flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" role="status">
          <div>
            <p className="font-bold">{portefeuille.statut === "actif" ? "Tu n’as plus de tokens aujourd’hui. Ton solde se renouvelle à minuit, heure d’Abidjan." : "Tu as atteint ton quota quotidien du tuteur."}</p>
            <p className="text-sm text-slate-600">Consulte les abonnements pour voir les formules disponibles.</p>
          </div>
          <Link href="/eleve/offres?quota=atteint" className="student-button student-button-primary shrink-0">
            Voir les abonnements
          </Link>
        </section>
      ) : (
        <form action={poserQuestion} className="student-composer verre-fort sticky bottom-3 flex flex-col gap-3 p-3">
          {!conversationCommencee ? (
            <div className="student-chat-intro student-composer-welcome">
              <div className="student-chat-welcome">
                {niveau?.data?.name ? <span className="student-chat-level">{niveau.data.name}</span> : null}
                <h1 className="font-display text-3xl font-extrabold leading-tight">Je suis ton tuteur.</h1>
                <p className="student-tutor-welcome-copy">Pose-moi une question sur ton cours ou recopie un exercice. Je t’explique à ton niveau.</p>
              </div>
              <div className="student-tutor-identity student-home-tutor-identity" aria-label={`Tuteur attribué : ${tuteur.nom}`}>
                <AvatarTuteur nom={tuteur.nom} src={tuteur.avatar} />
                <span><strong>{tuteur.nom}</strong><small>{tuteur.fonction}</small></span>
              </div>
            </div>
          ) : null}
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
              {portefeuille.statut === "ancien" ? <QuotaUtilise utilisees={utilisees} limite={limite} /> : null}
              <p className="mt-2 text-xs text-slate-600">
                Le tuteur IA prépare une explication adaptée à ta question pour t’aider à comprendre.
              </p>
            </div>
            <BoutonEnvoyer nom={tuteur.nom} avatar={tuteur.avatar} desactive={portefeuille.statut === "indisponible"} />
          </div>
        </form>
      )}
    </main>
  );
}

