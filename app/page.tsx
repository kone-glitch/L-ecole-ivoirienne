import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/site-config";
import MarqueEcole from "./MarqueEcole";
import {
  avantagesOffre,
  dureeForfait,
  NOMS_OFFRES,
  NOMS_PERIODES,
  type LimitesOffre,
} from "@/lib/abonnements-affichage";
import "./home.css";

type ForfaitAccueil = {
  id: number;
  tier: string;
  period: string;
  price_xof: number;
  duration_days: number;
};

const prix = (montant: number) => new Intl.NumberFormat("fr-FR").format(montant) + " FCFA";

const TYPES_RESSOURCE: Record<string, string> = {
  cours: "Cours",
  exercice: "Exercice",
  annale: "Annale",
  corrige: "Corrigé",
  examen_blanc: "Examen blanc",
  fiche: "Fiche",
  programme: "Programme officiel",
};

export default async function Home() {
  const [{ copy, citations }, supabase] = await Promise.all([
    getSiteConfig(),
    createClient(),
  ]);

  const [
    { data: limites },
    { data: ressources },
    { data: niveaux },
    { data: matieres },
    { data: forfaits },
  ] = await Promise.all([
    supabase
      .from("tier_limits")
      .select("tier, ai_questions_per_day, quizzes_per_day, max_children, can_download, detailed_ai, full_dashboard"),
    supabase
      .from("resources")
      .select("id, title, type, exam_year, level_id, subject_id")
      .eq("published", true)
      .order("created_at", { ascending: false })
      .limit(6),
    supabase.from("levels").select("id, name").in("exam", ["BEPC", "BAC"]),
    supabase.from("subjects").select("id, name"),
    supabase
      .from("plans")
      .select("id, tier, period, price_xof, duration_days")
      .in("tier", ["standard", "premium"])
      .eq("active", true)
      .order("duration_days", { ascending: true }),
  ]);
  const parOffre = (limites ?? []) as LimitesOffre[];
  const forfaitsActifs = (forfaits ?? []) as ForfaitAccueil[];
  const nomNiveau = (id: number) => niveaux?.find((niveau) => niveau.id === id)?.name ?? "";
  const nomMatiere = (id: number | null) => matieres?.find((matiere) => matiere.id === id)?.name ?? "";

  return (
    <main className="home-page">
      <div className="home-shell">
        <header className="home-header">
          <Link href="/" className="home-brand" aria-label="L’École Ivoirienne, accueil">
            <MarqueEcole />
            <span>L’École Ivoirienne</span>
          </Link>
          <nav className="home-nav" aria-label="Navigation principale">
            <Link href="/eleve" className="home-nav-link home-nav-courses">Accéder aux cours</Link>
            <Link href="#home-offers" className="home-nav-link">Découvrir les offres</Link>
            <Link href="/connexion" className="home-nav-login">Connexion</Link>
            <div className="home-nav-audiences" aria-label="Créer un compte">
              <Link href="/inscription-eleve" className="home-button home-button-primary home-nav-cta" aria-label="Créer un compte élève">
                Élève
              </Link>
              <Link href="/inscription" className="home-button home-button-secondary home-nav-parent" aria-label="Créer un compte parent">
                Parent
              </Link>
            </div>
          </nav>
        </header>

        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero-copy">
            <p className="home-eyebrow">BEPC · BAC · PROGRAMMES IVOIRIENS</p>
            <h1 id="home-title">{copy.heroTitle}</h1>
            <p className="home-hero-description">{copy.heroSubtitle}</p>
            <div className="home-actions">
              <Link href="/inscription-eleve" className="home-button home-button-primary home-action-student">
                {copy.studentCta}
              </Link>
              <Link href="/inscription" className="home-button home-button-secondary home-action-parent">
                {copy.parentCta}
              </Link>
              <Link href="/eleve" className="home-button home-button-secondary home-action-courses">
                Accéder aux cours <span aria-hidden="true">↗</span>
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

        <section id="home-offers" className="home-offers" aria-labelledby="home-offers-title">
          <div className="home-section-heading home-offers-heading">
            <p className="home-eyebrow">OFFRES</p>
            <h2 id="home-offers-title">{copy.plansTitle}</h2>
            <p>Compare les avantages, prix et durées des forfaits actifs avant de choisir.</p>
          </div>
          <div className="home-plan-list">
            {[
              {
                tier: "gratuit",
                suffixe: "Gratuit",
                description: "Découvrir les ressources et le tuteur avec les limites de l’offre gratuite.",
                href: "/inscription-eleve",
                action: "Commencer gratuitement",
              },
              {
                tier: "standard",
                suffixe: "Recommandé",
                description: "Choisir un forfait Standard selon la période qui convient.",
                href: "/offres/standard",
                action: "Voir les forfaits Standard",
              },
              {
                tier: "premium",
                suffixe: "Accès complet",
                description: "Consulter les forfaits Premium et leurs avantages configurés.",
                href: "/offres/premium",
                action: "Voir les forfaits Premium",
              },
            ].map(({ tier, suffixe, description, href, action }, index) => {
              const nom = NOMS_OFFRES[tier] ?? tier;
              const limite = parOffre.find((offre) => offre.tier === tier);
              const forfaitsTier = forfaitsActifs.filter((forfait) => forfait.tier === tier);
              return (
                <article className={`home-plan home-plan-${tier}`} key={tier}>
                  <div className="home-plan-main">
                    <span className="home-plan-number" aria-hidden="true">0{index + 1}</span>
                    <div className="home-plan-heading">
                      <h3>{nom}</h3>
                      <span className={`home-plan-badge ${tier === "standard" ? "is-recommended" : ""}`}>
                        {suffixe}
                      </span>
                    </div>
                    <p className="home-plan-description">{description}</p>
                  </div>
                  {tier === "gratuit" ? (
                    <p className="home-plan-price-note">0 FCFA · accès gratuit</p>
                  ) : forfaitsTier.length > 0 ? (
                    <ul className="home-plan-prices" aria-label={`Prix de l’offre ${nom}`}>
                      {forfaitsTier.map((forfait) => (
                        <li key={forfait.id}>
                          <span>
                            {NOMS_PERIODES[forfait.period] ?? forfait.period}
                            <small>{dureeForfait(forfait.duration_days)}</small>
                          </span>
                          <strong>{prix(forfait.price_xof)}</strong>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="home-plan-price-note">Aucun forfait actif pour le moment.</p>
                  )}
                  <ul className="home-plan-benefits">
                    {avantagesOffre(limite).map((benefice) => (
                      <li key={benefice}>{benefice}</li>
                    ))}
                  </ul>
                  <Link
                    href={href}
                    className={`home-button home-plan-button ${tier === "gratuit" ? "home-button-primary" : tier === "standard" ? "home-button-standard" : "home-button-premium"}`}
                  >
                    {action}
                  </Link>
                </article>
              );
            })}
          </div>
        </section>

        {citations.length > 0 ? (
          <section className="home-citations" aria-labelledby="home-citations-title">
            <div className="home-citation-heading">
              <p className="home-eyebrow">REPÈRES POUR APPRENDRE</p>
              <h2 id="home-citations-title">Des paroles qui accompagnent le travail</h2>
            </div>
            <div className="home-citation-list">
              {citations.map((item) => (
                <figure className="home-citation" key={item.id}>
                  <blockquote>{item.citation}</blockquote>
                  {item.attribution ? <figcaption>{item.attribution}</figcaption> : null}
                </figure>
              ))}
            </div>
            <span className="home-math-motif" aria-hidden="true">∑ · √ · π · ∞</span>
          </section>
        ) : null}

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

        {ressources && ressources.length > 0 ? (
          <section className="home-resources" aria-labelledby="home-resources-title">
            <div className="home-section-heading">
              <p className="home-eyebrow">RESSOURCES PUBLIÉES</p>
              <h2 id="home-resources-title">Des cours et annales pour les classes d’examen</h2>
              <p>Voici une sélection de cours et d’annales. Après connexion, le contenu choisi sera repéré dans la bibliothèque.</p>
            </div>
            <ul className="home-resource-list">
              {ressources.map((ressource) => (
                <li className="home-resource-row" key={ressource.id}>
                  <Link
                    href={`/eleve/bibliotheque?ressource=${ressource.id}#ressource-${ressource.id}`}
                    className="home-resource-row-link"
                    aria-label={`Consulter « ${ressource.title} » dans la bibliothèque`}
                  >
                    <div>
                      <p className="home-resource-title">{ressource.title}</p>
                      <p className="home-resource-meta">
                        {TYPES_RESSOURCE[ressource.type] ?? ressource.type}
                        {ressource.level_id ? ` · ${nomNiveau(ressource.level_id)}` : ""}
                        {ressource.subject_id ? ` · ${nomMatiere(ressource.subject_id)}` : ""}
                        {ressource.exam_year ? ` · ${ressource.exam_year}` : ""}
                      </p>
                    </div>
                    <span className="home-resource-open">Voir dans la bibliothèque <span aria-hidden="true">↗</span></span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href="/inscription-eleve" className="home-button home-button-secondary">
              Créer un compte pour accéder aux ressources
            </Link>
          </section>
        ) : null}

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
