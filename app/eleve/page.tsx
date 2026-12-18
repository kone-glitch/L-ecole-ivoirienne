import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { etatAbonnement } from "@/lib/abonnement";
import PortefeuilleTokens from "./tuteur/PortefeuilleTokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { conversionAffichage, texteEquivalences } from "@/lib/tokens-tuteur";
import { lirePortefeuilleTuteur } from "@/lib/portefeuille-tuteur";
import QuotaUtilise from "./QuotaUtilise";
import CodeFamille from "./CodeFamille";
import { poserQuestion } from "./tuteur/actions";
import AvatarTuteur from "./tuteur/AvatarTuteur";
import LogoEcoleChat from "./tuteur/LogoEcoleChat";
import BoutonEnvoyer from "./tuteur/BoutonEnvoyer";
import { identiteTuteur } from "@/lib/identite-tuteur";
import { Link2, Sparkles } from "lucide-react";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; outil?: string; quota?: string }>;
}) {
  const { erreur, outil, quota } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("full_name, role, level_id, parent_id, family_code")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "student") redirect("/parent");
  // Candidat à un concours sans classe : son espace est ailleurs.
  if (!moi.level_id) redirect("/candidat");

  const { data: niveau } = await supabase.from("levels").select("name").eq("id", moi.level_id).single();
  const etat = await etatAbonnement(user.id);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [{ data: limites }, { data: usage }, tuteur, portefeuille, affichage] = await Promise.all([
    supabase.from("tier_limits").select("ai_questions_per_day").eq("tier", etat.offre).single(),
    supabase
      .from("usage_daily")
      .select("ai_questions")
      .eq("student_id", user.id)
      .eq("day", aujourdhui)
      .maybeSingle(),
    identiteTuteur(),
    lirePortefeuilleTuteur(user.id),
    createAdminClient().from("ai_display_settings").select("*").eq("singleton", true).maybeSingle(),
  ]);

  const equivalents = portefeuille.statut === "actif"
    ? texteEquivalences(portefeuille.consommes, conversionAffichage(affichage.error ? null : affichage.data))
    : null;
  const utilisees = usage?.ai_questions ?? 0;
  const limite = limites?.ai_questions_per_day ?? null;
  const quotaAtteint = portefeuille.statut === "actif" ? portefeuille.solde === 0
    : portefeuille.statut === "ancien" && (quota === "atteint" || (limite !== null && utilisees >= limite));
  const prenom = (moi.full_name ?? "").split(" ")[0];
  const afficherCodeFamille = outil === "code-famille" && !moi.parent_id;

  return (
    <main className="student-chat-home">
      <section className="student-chat-stage">
        <div className="student-chat-brand-heading">
          <div>
            {portefeuille.statut !== "ancien" ? <PortefeuilleTokens solde={portefeuille.statut === "actif" ? portefeuille.solde : null} plafond={portefeuille.statut === "actif" ? portefeuille.plafond : null} detail={equivalents ? `Consommés : ${equivalents}` : undefined} /> : null}
          </div>
          <LogoEcoleChat />
        </div>

        {erreur ? <p className="student-chat-alert" role="alert">{erreur}</p> : null}

        <form action={poserQuestion} className="student-chat-compose">
          <div className="student-chat-intro student-composer-welcome">
            <div className="student-chat-welcome">
              <span className="student-chat-level">{niveau?.name ?? "Espace élève"}</span>
              <h1>Bonjour{prenom ? ` ${prenom}` : ""}</h1>
              <h2>Que veux-tu apprendre aujourd’hui ?</h2>
              <p>Écris ta question ou recopie ton exercice. Le tuteur te répond au niveau de ta classe.</p>
            </div>
            <div className="student-tutor-identity student-home-tutor-identity" aria-label={`Tuteur attribué : ${tuteur.nom}`}>
              <AvatarTuteur nom={tuteur.nom} src={tuteur.avatar} />
              <span><strong>{tuteur.nom}</strong><small>{tuteur.fonction}</small></span>
            </div>
            <p className="student-chat-footnote">
              <Sparkles size={14} aria-hidden="true" /> Le tuteur adapte ses explications au niveau de ta classe.
            </p>
          </div>
          <input type="hidden" name="c" value="" />
          <textarea
            name="question"
            aria-label="Ta question de cours ou ton exercice"
            aria-describedby={quotaAtteint ? "student-quota-alert" : undefined}
            rows={9}
            maxLength={600}
            required
            placeholder="Écris ta question ou recopie ton exercice…"
          />
          {quotaAtteint ? (
            <p id="student-quota-alert" className="student-chat-quota-alert" role="status">
              <strong>{portefeuille.statut === "actif" ? "Tu n’as plus de tokens aujourd’hui. Ton solde se renouvelle à minuit, heure d’Abidjan." : "Ton quota quotidien est atteint."}</strong> Tu peux continuer à préparer ta question, puis
              <a href="/eleve/offres">voir les abonnements</a> ou revenir demain.
            </p>
          ) : null}
          <div className="student-chat-compose-footer">
            {portefeuille.statut === "ancien" ? <QuotaUtilise utilisees={utilisees} limite={limite} /> : null}
            <BoutonEnvoyer nom={tuteur.nom} avatar={tuteur.avatar} desactive={quotaAtteint || portefeuille.statut === "indisponible"} />
          </div>
        </form>

        {afficherCodeFamille ? (
          <section className="student-tool-panel" aria-label="Code famille">
            <div className="student-tool-panel-heading"><Link2 size={17} aria-hidden="true" /><strong>Code famille</strong></div>
            <CodeFamille code={moi.family_code} erreur={erreur === "code-famille"} />
          </section>
        ) : null}
      </section>
    </main>
  );
}

