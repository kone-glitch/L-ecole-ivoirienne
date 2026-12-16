import { questionsParJour } from "@/lib/questions-jour";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { etatAbonnement } from "@/lib/abonnement";
import BandeauAbonnement from "../BandeauAbonnement";
import CommuniqueExamen from "./CommuniqueExamen";
import CoursDuJour from "./CoursDuJour";
import AvisDashboardSummary from "../AvisDashboardSummary";
import CarteParrainage from "../parrainage/CarteParrainage";
import OffresContenu from "../OffresContenu";
import QuotaUtilise from "./QuotaUtilise";
import CodeFamille from "./CodeFamille";
import { poserQuestion } from "./tuteur/actions";
import { ArrowUp, BookOpen, History, Sparkles } from "lucide-react";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string }>;
}) {
  const { erreur } = await searchParams;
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
  const [limite, { data: usage }] = await Promise.all([
    questionsParJour(user.id),
    supabase
      .from("usage_daily")
      .select("ai_questions")
      .eq("student_id", user.id)
      .eq("day", aujourdhui)
      .maybeSingle(),
  ]);

  const utilisees = usage?.ai_questions ?? 0;
  const quotaAtteint = limite !== null && utilisees >= limite;
  if (quotaAtteint) {
    return (
      <>
        {!moi.parent_id ? (
          <div className="mx-auto w-full max-w-3xl px-6 pt-6">
            <CodeFamille code={moi.family_code} />
          </div>
        ) : null}
        <CoursDuJour userId={user.id} />
        <CommuniqueExamen niveauId={moi.level_id} userId={user.id} offre={etat.offre} />
        <div className="student-dashboard-extra">
          <CarteParrainage userId={user.id} nom={moi.full_name} href="/eleve/parrainage" />
        </div>
        <OffresContenu userId={user.id} role="eleve" quotaAtteint />
      </>
    );
  }
  const prenom = (moi.full_name ?? "").split(" ")[0];

  return (
    <main className="student-chat-home">
      <AvisDashboardSummary />
      <BandeauAbonnement userId={user.id} role="eleve" />
      <CoursDuJour userId={user.id} />
      <CommuniqueExamen niveauId={moi.level_id} userId={user.id} offre={etat.offre} />
      <div className="student-dashboard-extra">
        <CarteParrainage userId={user.id} nom={moi.full_name} href="/eleve/parrainage" />
      </div>

      <section className="student-chat-stage">
        <div className="student-chat-welcome">
          <span className="student-chat-level">{niveau?.name ?? "Espace élève"}</span>
          <h1>Bonjour{prenom ? ` ${prenom}` : ""}</h1>
          <h2>Qu’est-ce que tu veux apprendre aujourd’hui ?</h2>
          <p>Pose une question sur ton cours ou demande de l’aide pour un exercice.</p>
        </div>

        {!moi.parent_id ? (
          <CodeFamille code={moi.family_code} erreur={erreur === "code-famille"} />
        ) : null}

        <form action={poserQuestion} className="student-chat-compose">
            <input type="hidden" name="c" value="" />
            <textarea
              name="question"
              aria-label="Ta question de cours ou ton exercice"
              rows={3}
              maxLength={600}
              required
              placeholder="Écris ta question ou recopie ton exercice…"
            />
            <div className="student-chat-compose-footer">
              <QuotaUtilise utilisees={utilisees} limite={limite} />
              <button type="submit" className="student-button student-button-primary student-chat-send" aria-label="Envoyer la question">
                <ArrowUp size={18} aria-hidden="true" />
                <span>Envoyer</span>
              </button>
            </div>
        </form>

        <div className="student-chat-shortcuts">
          <Link href="/eleve/bibliotheque"><BookOpen size={16} aria-hidden="true" />Bibliothèque</Link>
          <Link href="/eleve/historique"><History size={16} aria-hidden="true" />Mes conversations</Link>
        </div>

        <p className="student-chat-footnote">
          <Sparkles size={14} aria-hidden="true" /> Le tuteur adapte ses explications au niveau de ta classe.
        </p>
      </section>
    </main>
  );
}
