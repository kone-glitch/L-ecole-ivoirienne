import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { createClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/site-config";
import "./home.css";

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

const NOMS: Record<string, string> = {
  gratuit: "Gratuit",
  standard: "Standard",
  premium: "Premium",
};

const prix = (montant: number) =>
  new Intl.NumberFormat("fr-FR").format(montant) + " FCFA";

function avantages(limites?: Limites) {
  if (!limites) return [];
  return [
    `${limites.ai_questions_per_day} question${limites.ai_questions_per_day > 1 ? "s" : ""} au tuteur par jour`,
    limites.quizzes_per_day == null
      ? "Quiz illimités"
      : `${limites.quizzes_per_day} quiz par jour`,
    limites.can_download ? "Cours et réponses à télécharger" : "Lecture en ligne",
    limites.full_dashboard
      ? "Suivi complet pour les parents"
      : "Suivi simple pour les parents",
    ...(limites.detailed_ai ? ["Explications détaillées"] : []),
  ];
}

export default async function Home() {
  const [{ copy, secondaryColor }, supabase] = await Promise.all([
    getSiteConfig(),
    createClient(),
  ]);

  const [{ data: limites }, { data: forfaits }] = await Promise.all([
    supabase.from("tier_limits").select("*"),
    supabase.from("plans").select("tier, period, price_xof").eq("active", true),
  ]);

  const parOffre = (limites ?? []) as Limites[];
  const listeForfaits = (forfaits ?? []) as Forfait[];
  const prixMois = (offre: string) =>
    listeForfaits.find((forfait) => forfait.tier === offre && forfait.period === "mois")
      ?.price_xof;
  const style = { "--brand-secondary": secondaryColor } as CSSProperties;

  return (
    <main className="home-page" style={style}>
      <div className="home-shell">
        <header className="home-header">
          <Link href="/" className="home-brand" aria-label="L’École Ivoirienne, accueil">
            <Image
              src="/logo.png"
              alt=""
              width={320}
              height={160}
              priority
              className="home-logo"
            />
            <span>L’École Ivoirienne</span>
          </Link>
          <nav className="home-nav" aria-label="Navigation principale">
            <Link href="/connexion" className="home-nav-login">Connexion</Link>
            <Link href="/inscription-eleve" className="home-button home-button-primary home-nav-cta">
              {copy.studentCta}
            </Link>
          </nav>
        </header>

        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero-copy">
            <p className="home-eyebrow">BEPC · BAC · PROGRAMMES IVOIRIENS</p>
            <h1 id="home-title">{copy.heroTitle}</h1>
            <p className="home-hero-description">{copy.heroSubtitle}</p>
            <div className="home-actions">
              <Link href="/inscription-eleve" className="home-button home-button-primary">
                {copy.studentCta}
              </Link>
              <Link href="/inscription" className="home-button home-button-secondary">
                {copy.parentCta}
              </Link>
            </div>
            <p className="home-reassurance">{copy.reassurance}</p>
          </div>

          <aside className="home-example" aria-label="Exemple d’explication du tuteur">
            <p className="home-example-label">EXEMPLE PÉDAGOGIQUE</p>
            <h2>Résoudre une équation du second degré</h2>
            <p className="home-example-question">Comment résoudre x² − 5x + 6 = 0 ?</p>
            <ol>
              <li>On calcule le discriminant : Δ = 25 − 24 = 1.</li>
              <li>Comme Δ est positif, l’équation a deux solutions : 2 et 3.</li>
            </ol>
            <p className="home-example-practice">À ton tour : essaie avec x² − 7x + 12 = 0.</p>
          </aside>
        </section>

        <section className="home-services" aria-labelledby="home-services-title">
          <div className="home-section-heading">
            <p className="home-eyebrow">POUR LES ÉLÈVES ET LES FAMILLES</p>
            <h2 id="home-services-title">Des outils pour apprendre et suivre les progrès</h2>
          </div>
          <div className="home-service-list">
            {[
              { title: copy.tutorTitle, text: copy.tutorText },
              { title: copy.coursesTitle, text: copy.coursesText },
              { title: copy.familyTitle, text: copy.familyText },
            ].map((service, index) => (
              <article className="home-service" key={service.title}>
                <span className="home-service-index" aria-hidden="true">0{index + 1}</span>
                <div>
                  <h3>{service.title}</h3>
                  <p>{service.text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="home-offers" aria-labelledby="home-offers-title">
          <div className="home-section-heading home-offers-heading">
            <p className="home-eyebrow">OFFRES</p>
            <h2 id="home-offers-title">{copy.plansTitle}</h2>
            <p>{copy.plansText}</p>
          </div>
          <div className="home-plan-list">
            {["gratuit", "standard", "premium"].map((tier) => {
              const mensuel = prixMois(tier);
              const nom = NOMS[tier] ?? tier;
              return (
                <article className="home-plan" key={tier}>
                  <div className="home-plan-main">
                    <h3>{nom}</h3>
                    <p className="home-plan-price">
                      {tier === "gratuit"
                        ? "0 FCFA"
                        : mensuel
                          ? prix(mensuel)
                          : "Bientôt disponible"}
                      {tier !== "gratuit" && mensuel ? (
                        <span> par mois</span>
                      ) : null}
                    </p>
                  </div>
                  <ul className="home-plan-benefits">
                    {avantages(parOffre.find((offre) => offre.tier === tier)).map((benefice) => (
                      <li key={benefice}>{benefice}</li>
                    ))}
                  </ul>
                  <Link
                    href="/inscription-eleve"
                    className={`home-button home-plan-button ${tier === "gratuit" ? "home-button-primary" : tier === "standard" ? "home-button-standard" : "home-button-premium"}`}
                  >
                    {tier === "gratuit" ? "Commencer" : `Choisir ${nom}`}
                  </Link>
                </article>
              );
            })}
          </div>
        </section>

        <section className="home-closing" aria-labelledby="home-closing-title">
          <div>
            <p className="home-eyebrow">POUR COMMENCER</p>
            <h2 id="home-closing-title">{copy.closingTitle}</h2>
            <p>{copy.closingText}</p>
          </div>
          <Link href="/inscription-eleve" className="home-button home-button-primary">
            {copy.closingCta}
          </Link>
        </section>

        <footer className="home-footer">
          <p>© 2026 L’École Ivoirienne</p>
          <nav aria-label="Liens de pied de page">
            <Link href="/connexion">Connexion</Link>
            <Link href="/inscription">Inscription parent</Link>
            <Link href="/inscription-eleve">Inscription élève</Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
