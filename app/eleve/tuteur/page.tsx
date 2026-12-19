import { redirect } from "next/navigation";
import NeigeNoel from "../../NeigeNoel";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { totalTokensMesures } from "@/lib/tokens-tuteur";
import Link from "next/link";
import { ArrowLeft, BookOpen, Download, MessageCirclePlus } from "lucide-react";
import PhotoExerciceBientot from "./PhotoExerciceBientot";
import "./tuteur-mobile.css";
import PortefeuilleTokens from "./PortefeuilleTokens";
import { lirePortefeuilleTuteur } from "@/lib/portefeuille-tuteur";
import QuotaUtilise from "../QuotaUtilise";
import { poserQuestion } from "./actions";
import Contenu from "./Contenu";
import BoutonEnvoyer from "./BoutonEnvoyer";
import AvatarTuteur from "./AvatarTuteur";
import LogoEcoleChat from "./LogoEcoleChat";
import { identiteTuteur } from "@/lib/identite-tuteur";
import LienQuizDuCours from "../quiz/LienQuizDuCours";
import ParcoursSeances from "../cours/ParcoursSeances";
import { lireFicheTuteur, raccourciCoursDuJour } from "./fiche-lecture";
import { urlFicheTuteur } from "@/lib/fiche-tuteur-lecture";
import { estReponseCourtoise } from "@/lib/ia/courtoisie";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; erreur?: string; info?: string; quota?: string; lire?: string }>;
}) {
  const { c, erreur, info, quota, lire: fiche } = await searchParams;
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
  const [{ data: lim }, { data: usage }, tokens, portefeuille, niveau] = await Promise.all([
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
    lirePortefeuilleTuteur(user.id),
    moi.level_id ? supabase.from("levels").select("name").eq("id", moi.level_id).maybeSingle() : null,
  ]);
  const totalTokens = tokens.error ? null : totalTokensMesures(tokens.data, tokens.count);
  const nombre = new Intl.NumberFormat("fr-CI");
  const nombreTokens = totalTokens === null ? null : nombre.format(totalTokens);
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

  const [lecture, coursDuJour] = moi.level_id ? await Promise.all([
    fiche ? lireFicheTuteur(supabase, moi.level_id, fiche) : null,
    !fiche && !c ? raccourciCoursDuJour(supabase, moi.level_id, user.id) : null,
  ]) : [null, null];
  const conversationCommencee = Boolean(messages?.length);


  return (
    <main className="lei-tutor" data-conversation={conversationCommencee || Boolean(lecture)}>
        <NeigeNoel />
      <header className="lei-tutor-header">
        <Link href="/eleve" className="lei-tutor-back" aria-label="Revenir à l’accueil élève">
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <div className="lei-tutor-header-copy">
          <h1>Tuteur IA</h1>
          <p>L’École Ivoirienne</p>
        </div>
        <LogoEcoleChat />
      </header>

      <div className="lei-tutor-tools">
        {portefeuille.statut !== "ancien" ? (
          <PortefeuilleTokens solde={portefeuille.statut === "actif" ? portefeuille.solde : null}
            plafond={portefeuille.statut === "actif" ? portefeuille.plafond : null}
            consommes={portefeuille.statut === "actif" ? portefeuille.consommes : null} />
        ) : (
          <p className="lei-tutor-legacy" aria-live="polite">
            Tokens mesurés aujourd’hui : <strong>{nombreTokens ?? "Indisponible"}</strong>
            <small>Sans effet sur ton quota de questions</small>
          </p>
        )}
        <div className="lei-tutor-actions">
          {c && conversationCommencee ? (
            <a href={`/eleve/tuteur/telecharger?c=${encodeURIComponent(c)}`} download className="lei-tutor-tool"
              title="Télécharger le fil">
              <Download size={17} aria-hidden="true" /> <span>Télécharger le fil</span>
            </a>
          ) : null}
          <Link href="/eleve/tuteur" className="lei-tutor-tool" title="Nouvelle conversation">
            <MessageCirclePlus size={17} aria-hidden="true" /> <span>Nouvelle conversation</span>
          </Link>
        </div>
      </div>

      {!quotaAtteint && erreur ? <p role="alert" className="lei-tutor-alert">{erreur}</p> : null}

      {conversationCommencee && messages ? (
        <ol className="lei-tutor-thread" aria-label="Conversation avec le tuteur">
          {messages.map((m) => m.role === "user" ? (
            <li key={m.id} className="lei-tutor-question">
              <p className="lei-tutor-message-label">Toi</p>
              <Contenu texte={m.content} />
            </li>
          ) : (
            <li key={m.id} className="lei-tutor-answer-row">
              <AvatarTuteur nom={tuteur.nom} src={tuteur.avatar} className="lei-tutor-thread-avatar" />
              <article className="lei-tutor-answer">
                <p className="lei-tutor-message-label">{tuteur.nom}</p>
                <Contenu texte={mettreEnValeurLesEtapes(m.content)} />
                {peutTelecharger ? (
                  <Link href={`/eleve/tuteur/reponse?m=${m.id}`} target="_blank" className="lei-tutor-answer-download">
                    Télécharger cette réponse (PDF)
                  </Link>
                ) : (
                  <p className="lei-tutor-answer-note">Téléchargement : offre Standard ou Premium</p>
                )}
              </article>
            </li>
          ))}
        </ol>
      ) : null}

      {estReponseCourtoise(info) ? (
        <div className="lei-tutor-answer-row" role="status" aria-live="polite">
          <AvatarTuteur nom={tuteur.nom} src={tuteur.avatar} className="lei-tutor-thread-avatar" />
          <article className="lei-tutor-answer">
            <p className="lei-tutor-message-label">{tuteur.nom}</p>
            <p>{info}</p>
          </article>
        </div>
      ) : null}

      {coursDuJour ? (
        <section className="lei-tutor-course-invite" aria-label="Cours du jour">
          <p><strong>Cours du jour</strong><br />{coursDuJour.titre}</p>
          <Link href={urlFicheTuteur(coursDuJour.id)} prefetch={false} className="lei-tutor-tool">
            <BookOpen size={17} aria-hidden="true" /> Lire le cours
          </Link>
        </section>
      ) : null}

      {lecture ? (
        <article id="lecture-cours" className="lei-tutor-course" aria-labelledby="titre-lecture-cours">
          <p className="lei-tutor-message-label">Fiche de cours · {lecture.matiere}</p>
          <h2 id="titre-lecture-cours">{lecture.titre}</h2>
          {lecture.mode === "seances" && fiche ? (
            <ParcoursSeances key={fiche} id={fiche} initial={lecture.parcours} />
          ) : lecture.mode === "fiche" ? (
            <>
              <Contenu texte={lecture.texte} notationScolaire={lecture.maths} />
              {fiche ? <LienQuizDuCours id={fiche} supabase={supabase} /> : null}
            </>
          ) : null}
        </article>
      ) : fiche ? (
        <p id="lecture-cours" role="status" className="lei-tutor-alert">
          Cette fiche n’est pas accessible. <Link className="underline" href="/eleve/bibliotheque">Voir mes cours</Link>
        </p>
      ) : null}

      {quotaAtteint ? (
        <section className="lei-tutor-quota" role="status">
          <div>
            <h2>{portefeuille.statut === "actif" ? "Tu n’as plus de tokens aujourd’hui" : "Tu as atteint ton quota quotidien"}</h2>
            <p>{portefeuille.statut === "actif" ? "Ton solde se renouvelle à minuit, heure d’Abidjan." : "Consulte les abonnements pour voir les formules disponibles."}</p>
          </div>
          <Link href="/eleve/offres?quota=atteint" className="lei-tutor-tool">Voir les abonnements</Link>
        </section>
      ) : (
        <form action={poserQuestion} className="lei-tutor-composer">
          {!conversationCommencee && !lecture ? (
            <div className="lei-tutor-welcome">
              {niveau?.data?.name ? <span className="lei-tutor-level">Niveau : {niveau.data.name}</span> : null}
              <h2>Je suis ton tuteur.</h2>
              <p>Pose-moi une question sur ton cours ou recopie un exercice. Je t’explique à ton niveau.</p>
              <div className="lei-tutor-identity">
                <AvatarTuteur nom={tuteur.nom} src={tuteur.avatar} />
                <span><strong>{tuteur.nom}</strong><small>{tuteur.fonction}</small></span>
              </div>
            </div>
          ) : null}
          <input type="hidden" name="c" value={c ?? ""} />
          <div className="lei-tutor-dock lei-dock-givre">
            <label htmlFor="student-question" className="sr-only">Ta question ou ta réponse à l’exercice</label>
            <div className="lei-tutor-input-row">
              <textarea id="student-question" name="question" rows={2} maxLength={600} required
                placeholder="Pose ta question…" className="lei-tutor-input" />
              <BoutonEnvoyer nom={tuteur.nom} avatar={tuteur.avatar} desactive={portefeuille.statut === "indisponible"} />
            </div>
            {portefeuille.statut === "ancien" ? <QuotaUtilise utilisees={utilisees} limite={limite} /> : null}
            <PhotoExerciceBientot />
          </div>
        </form>
      )}
    </main>
  );
}

// Valorise uniquement des intitulés déjà écrits par le tuteur, sans inventer d’étape
// et sans toucher aux blocs de formule multilignes ni aux schémas.
function mettreEnValeurLesEtapes(texte: string) {
  return texte.split(/(\$\$[\s\S]*?\$\$|\[SCHEMA\][\s\S]*?\[\/SCHEMA\])/g)
    .map((partie, i) => i % 2 ? partie : partie.replace(/^(?:[ \t]*\*\*)?((?:[ÉE]tape[ \t]+\d+|R[ée]sultat)(?:[ \t]*[:–-][ \t]*[^\r\n*]+)?)(?:\*\*)?[ \t]*$/gim, "## $1"))
    .join("");
}
