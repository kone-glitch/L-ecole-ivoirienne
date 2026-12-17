import { questionsParJour } from "@/lib/questions-jour";
import { redirect } from "next/navigation";
import { offresAvec, peutTelecharger as droitTelecharger } from "@/lib/classe-examens";
import { createClient } from "@/lib/supabase/server";
import Image from "next/image";
import Link from "next/link";
import { Download, MessageCirclePlus, Paperclip } from "lucide-react";
import BandeauAbonnement from "../../BandeauAbonnement";
import QuotaUtilise from "../QuotaUtilise";
import { lienWhatsApp } from "@/lib/contact";
import { poserQuestion } from "./actions";
import Contenu from "./Contenu";
import Accueil from "./Accueil";
import BoutonEnvoyer from "./BoutonEnvoyer";
import AllerReponse from "./AllerReponse";
import { missionDe } from "@/lib/ia";
import { pieceDuTuteur } from "@/lib/copie-eleve";
import { nomTuteur } from "@/lib/nom-tuteur";
import { seanceDe } from "@/lib/cours-eleve";
import BoutonCours from "./BoutonCours";
import CarteCours from "./CarteCours";
import EmploiClasse from "../emploi-du-temps/EmploiClasse";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; erreur?: string; info?: string; quota?: string; copie?: string; fiche?: string; q?: string; seance?: string }>;
}) {
  const { c, erreur, info, quota, copie, fiche, q, seance: seanceDemandee } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role, level_id").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent");
  // Cours du jour : la séance et la conversation vont ensemble. Depuis l'historique, la conversation suffit.
  const trouvee = seanceDemandee
    ? await seanceDe(user.id, { id: seanceDemandee })
    : c && !copie && !fiche
      ? await seanceDe(user.id, { conversation: c })
      : null;
  const seance = trouvee && (!c || trouvee.conversation_id === c) ? trouvee : null;
  if (seanceDemandee && !seance && !c) redirect("/eleve/emploi-du-temps?erreur=indisponible");
  if (seance?.conversation_id && !c && !erreur) redirect(`/eleve/tuteur?c=${seance.conversation_id}&seance=${seance.id}`);
  const { data: niveau } = moi.level_id
    ? await supabase.from("levels").select("name, exam").eq("id", moi.level_id).maybeSingle()
    : { data: null };

  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [limite, { data: usage }] = await Promise.all([
    questionsParJour(user.id),
    supabase
      .from("usage_daily")
      .select("ai_questions")
      .eq("student_id", user.id)
      .eq("day", aujourdhui)
      .maybeSingle(),
  ]);
  const nom = nomTuteur((await missionDe(user.id, offre === "standard" || offre === "premium" ? offre : "gratuit")).agentId);
  const [peutTelecharger, offresTelechargement] = await Promise.all([droitTelecharger(user.id), offresAvec("telechargements")]);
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

  const piece = !seance && (copie || fiche) ? await pieceDuTuteur(supabase, user.id, { copie, fiche }) : null;
  const questionCiblee = /^[1-9]\d?$/.test(q ?? "") ? `Explique-moi la question ${q} en détail.` : null;
  const debut = piece && !messages?.length ? (questionCiblee ?? piece.demande) : "";
  const dernier = messages?.at(-1);
  const coursDonne = Boolean(seance && messages?.some((m) => m.role === "assistant"));
  const derniere = dernier?.role === "assistant" ? dernier : null;

  return (
    <main className="student-tutor-page student-chat-shell mx-auto max-w-3xl">
      <header className="student-page-header student-chat-header">
        <div>
          <span className="student-page-eyebrow">Besoin d’aide ?</span>
          <h1 className="font-display text-3xl font-extrabold leading-tight">{nom}, ton tuteur</h1>
          <p className="text-sm text-slate-700">Explications, exemples et exercices corrigés, au niveau de ta classe.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {peutTelecharger && !seance && c && messages && messages.length > 0 ? (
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
      {!quotaAtteint && erreur ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p> : null}
      {(copie || fiche) && !seance && !piece && !erreur ? (
        <p role="status" className="mb-4 rounded-xl bg-orange-50 p-3 text-orange-800">
          {copie ? (
            <>
              Ce corrigé n’est plus en ligne : il est gardé 30 jours. Ouvre-le dans{" "}
              <Link href="/eleve/telechargements" className="font-semibold underline">Mes téléchargements</Link> et recopie ta question ci-dessous.
            </>
          ) : (
            `${nom} ne peut pas ouvrir ce document : il n’est pas prévu pour ta classe, ou il n’a pas de texte. Recopie ta question ci-dessous.`
          )}
        </p>
      ) : null}
      {info ? <p role="status" aria-live="polite" className="mb-4 rounded-xl bg-emerald-50 p-3 text-emerald-700">{info}</p> : null}

      {seance ? <CarteCours seance={seance} eleve={user.id} nom={nom} donne={coursDonne} /> : piece || messages?.length ? null : <EmploiClasse eleveId={user.id} depuis="tuteur" />}

      <div className="student-chat-thread mb-6 flex flex-col gap-4">
        {seance && !coursDonne ? null : messages && messages.length > 0 ? (
          messages.map((m) =>
            m.role === "user" ? (
              <div
                key={m.id}
                className="student-message-user student-chat-bubble student-chat-bubble-user ml-auto max-w-[88%] rounded-2xl rounded-br-md border border-vert-ci/25 bg-vert-ci/10 p-4 leading-relaxed"
              >
                <Contenu texte={m.content} />
              </div>
            ) : (
              <div
                key={m.id}
                id={`reponse-${m.id}`}
                className="student-message-assistant student-chat-bubble student-chat-bubble-assistant scroll-mt-24 mr-auto w-full max-w-[96%] rounded-2xl rounded-bl-md border border-white/80 bg-white/80 p-4 leading-relaxed"
              >
                <div className="student-message-heading">
                  <Image src="/logo-ecole.png" alt="" width={245} height={256} className="student-message-avatar" />
                  <p className="student-message-agent mb-0 text-xs font-bold uppercase tracking-wide">{nom}</p>
                </div>
                <Contenu texte={m.content} />
                <div className="mt-3 border-t border-slate-200 pt-2 text-xs">
                  {peutTelecharger ? (
                    <Link href={`/eleve/tuteur/reponse?m=${m.id}`} target="_blank" className="student-answer-download">
                      Télécharger cette réponse (PDF)
                    </Link>
                  ) : seance ? null : (
                    <span className="text-slate-600">Téléchargement : offres {offresTelechargement}</span>
                  )}
                </div>
              </div>
            )
          )
        ) : (
          <Accueil piece={piece?.titre ?? null} nom={nom} classe={niveau?.name ?? null} examen={niveau?.exam && niveau.exam !== "AUCUN" ? niveau.exam : null} />
        )}
        <div id="tuteur-en-cours" className="flex flex-col gap-4 empty:hidden" />
      </div>
      {derniere ? <AllerReponse id={`reponse-${derniere.id}`} /> : null}

      {quotaAtteint ? (
        <section className="verre-fort flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" role="status">
          <div>
            <p className="font-bold">Tu as atteint ton quota quotidien du tuteur.</p>
            <p className="text-sm text-slate-600">
              {seance && coursDonne && !seance.lecon_no ? "S’il reste une suite à ton cours, tu peux encore la demander. Tes autres questions attendront demain." : "Consulte les abonnements pour voir les formules disponibles."}
            </p>
          </div>
          {seance && coursDonne && !seance.lecon_no ? (
            <form action={poserQuestion}>
              <input type="hidden" name="c" value={c ?? ""} />
              <input type="hidden" name="seance" value={seance.id} />
              <input type="hidden" name="question" value="continue" />
              <BoutonCours attente="Préparation de la suite…">Continuer le cours</BoutonCours>
            </form>
          ) : null}
          <Link href="/eleve/offres?quota=atteint" className="student-button student-button-primary shrink-0">
            Voir les abonnements
          </Link>
        </section>
      ) : seance && !coursDonne ? null : (
        <>
          <form action={poserQuestion} className={`student-composer student-chat-composer verre-fort flex flex-col gap-3 p-3 ${messages?.length ? "sticky bottom-3" : "is-nouvelle"}`}>
            <input type="hidden" name="c" value={c ?? ""} />
            {seance ? <input type="hidden" name="seance" value={seance.id} /> : null}
            {piece ? (
              <div className="student-tutor-piece">
                <input type="hidden" name={copie ? "copie" : "fiche"} value={copie ?? fiche} />
                <Paperclip size={16} aria-hidden="true" />
                <span>{nom} voit : <Link href={piece.lien}>{piece.titre}</Link></span>
                <Link href={`/eleve/tuteur${c ? `?c=${c}` : ""}`}>Retirer</Link>
              </div>
            ) : null}
            <label htmlFor="student-question" className="sr-only">
              Ta question ou ta réponse à l’exercice
            </label>
            <textarea
              id="student-question"
              name="question"
              rows={2}
              maxLength={600}
              required
              key={debut}
              defaultValue={debut}
              placeholder={`Écris à ${nom}…`}
              className="student-composer-input w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <QuotaUtilise utilisees={utilisees} limite={limite} />
              </div>
              <BoutonEnvoyer nom={nom} rendu={Date.now()} />
            </div>
          </form>
          <p className="mt-4 px-1 text-xs text-slate-600">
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
        </>
      )}
      {offre !== "premium" ? (
        <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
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
    </main>
  );
}

