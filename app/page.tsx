import Image from "next/image";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type Limites = {
  tier: string;
  ai_questions_per_day: number;
  quizzes_per_day: number | null;
  max_children: number;
  can_download: boolean;
  detailed_ai: boolean;
  full_dashboard: boolean;
};
type Forfait = { tier: string; period: string; price_xof: number };

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const prix = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";

function avantages(l?: Limites): string[] {
  if (!l) return [];
  return [
    `${l.ai_questions_per_day} question${l.ai_questions_per_day > 1 ? "s" : ""} au tuteur par jour`,
    l.quizzes_per_day == null ? "Quiz illimités" : `${l.quizzes_per_day} quiz par jour`,
    l.can_download ? "Cours et réponses à télécharger" : "Lecture en ligne",
    l.full_dashboard ? "Suivi complet pour les parents" : "Suivi simple pour les parents",
    ...(l.detailed_ai ? ["Explications détaillées"] : []),
  ];
}

export default async function Home() {
  const supabase = await createClient();
  const { data: limites } = await supabase.from("tier_limits").select("*");
  const { data: forfaits } = await supabase
    .from("plans")
    .select("tier, period, price_xof")
    .eq("active", true);
  const parOffre = (limites ?? []) as Limites[];
  const listeForfaits = (forfaits ?? []) as Forfait[];
  const prixMois = (tier: string) =>
    listeForfaits.find((f) => f.tier === tier && f.period === "mois")?.price_xof;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
      <header className="verre-nav flex items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/logo.png" alt="École Ivoirienne" width={320} height={160} priority className="h-14 w-auto" />
          <span className="hidden font-display text-lg font-bold sm:block">École Ivoirienne</span>
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/connexion" className="btn btn-verre">Connexion</Link>
          <Link href="/inscription-eleve" className="btn btn-orange">Commencer</Link>
        </nav>
      </header>

      <section className="grid items-center gap-8 py-12 md:grid-cols-[1.1fr_0.9fr] md:py-20">
        <div>
          <h1 className="font-display text-4xl font-extrabold leading-tight sm:text-5xl">
            Prépare le BEPC et le BAC avec un tuteur qui suit le programme ivoirien
          </h1>
          <p className="mt-5 max-w-xl text-lg text-slate-700">
            Pose tes questions de cours, entraîne-toi avec des exercices corrigés et révise les annales.
            Les parents suivent le travail de leur enfant.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/inscription-eleve" className="btn btn-primaire">Je suis élève : commencer</Link>
            <Link href="/inscription" className="btn btn-verre">Je suis parent</Link>
          </div>
          <p className="mt-4 text-sm text-slate-600">Gratuit pour commencer, sans carte bancaire.</p>
        </div>

        <div className="verre-fort p-5">
          <p className="text-sm font-bold text-slate-600">Exemple d'échange avec le tuteur</p>
          <div className="mt-3 rounded-xl bg-white/70 p-3">
            <p className="text-sm font-bold text-vert-ci">Élève</p>
            <p>Comment résoudre x² − 5x + 6 = 0 ?</p>
          </div>
          <div className="mt-3 rounded-xl bg-white/80 p-3">
            <p className="text-sm font-bold text-orange-700">Tuteur</p>
            <p>Étape 1 : on calcule le discriminant. Δ = (−5)² − 4 × 1 × 6 = 1.</p>
            <p className="mt-1">Étape 2 : Δ est positif, donc x = 2 ou x = 3.</p>
            <p className="mt-2 font-bold">À toi : résous x² − 7x + 12 = 0.</p>
          </div>
        </div>
      </section>

      <section className="verre grid md:grid-cols-3">
        {[
          {
            titre: "Un tuteur qui répond à tes questions",
            texte: "Des explications simples, des exemples de la vie en Côte d'Ivoire, des schémas et des exercices corrigés.",
          },
          {
            titre: "Les cours et annales de ta classe",
            texte: "Pour la 3ᵉ et la Terminale : cours, exercices et sujets d'examen, rangés par matière.",
          },
          {
            titre: "Un suivi pour les parents",
            texte: "Le parent suit l'activité de son enfant et gère l'abonnement depuis son propre espace.",
          },
        ].map((b, i) => (
          <div key={b.titre} className={`p-6 ${i > 0 ? "border-t border-slate-200 md:border-l md:border-t-0" : ""}`}>
            <h2 className="font-display text-xl font-bold">{b.titre}</h2>
            <p className="mt-2 text-slate-700">{b.texte}</p>
          </div>
        ))}
      </section>

      <section className="py-14">
        <h2 className="max-w-3xl font-display text-3xl font-bold leading-tight">
          Commence gratuitement, passe à l'offre supérieure quand tu en as besoin
        </h2>
        <p className="mt-2 max-w-2xl text-slate-700">Le paiement se fait par Wave ou Orange Money, depuis ton espace.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {["gratuit", "standard", "premium"].map((tier) => {
            const mois = prixMois(tier);
            return (
              <div key={tier} className="verre-fort flex flex-col p-5">
                <h3 className="font-display text-xl font-bold">{NOMS[tier]}</h3>
                <p className="mt-1 text-2xl font-extrabold">
                  {tier === "gratuit" ? "0 FCFA" : mois ? prix(mois) : "Bientôt disponible"}
                  {tier !== "gratuit" && mois ? (
                    <span className="text-sm font-normal text-slate-600"> par mois</span>
                  ) : null}
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-700">
                  {avantages(parOffre.find((x) => x.tier === tier)).map((a) => (
                    <li key={a} className="flex gap-2">
                      <span className="text-vert-ci" aria-hidden="true">✓</span>
                      {a}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/inscription-eleve"
                  className={`btn mt-5 ${tier === "gratuit" ? "btn-primaire" : "btn-verre"}`}
                >
                  {tier === "gratuit" ? "Commencer" : `Choisir ${NOMS[tier]}`}
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      <section className="verre-orange flex flex-col items-start gap-4 p-8 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold leading-tight">Pose ta première question au tuteur</h2>
          <p className="mt-1 text-slate-700">Crée ton compte élève en une minute, c'est gratuit.</p>
        </div>
        <Link href="/inscription-eleve" className="btn btn-primaire">Créer mon compte élève</Link>
      </section>

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <p>© 2026 École Ivoirienne</p>
        <div className="flex gap-4">
          <Link href="/connexion" className="underline">Connexion</Link>
          <Link href="/inscription" className="underline">Inscription parent</Link>
          <Link href="/inscription-eleve" className="underline">Inscription élève</Link>
        </div>
      </footer>
    </div>
  );
}

