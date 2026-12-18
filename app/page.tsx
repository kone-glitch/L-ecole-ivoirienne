import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, GraduationCap, MessageCircle, Smartphone, Star, Trophy, UsersRound, CircleCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_HOME_COPY, getSiteConfig } from "@/lib/site-config";
import { bibliothequeOuverte } from "@/lib/bibliotheque-publique";
import { obtenirResumeAvis } from "@/lib/avis-dashboard";
import { type LimitesOffre } from "@/lib/abonnements-affichage";
import { lienWhatsApp, WHATSAPP_AFFICHE } from "@/lib/contact";
import InstallerApplication from "./InstallerApplication";
import MarqueEcole from "./MarqueEcole";
import LiensLegaux from "./LiensLegaux";
import NoterEtoiles from "./NoterEtoiles";
import TarifsAccueil, { type ForfaitPublic } from "./accueil/TarifsAccueil";
import "./accueil-public.css";

const RACINE = "https://ecoleivoirienne.online/";
const TITRE = "Ton tuteur IA pour réussir le BEPC et le BAC en Côte d’Ivoire";
const ACCROCHE = "Comprends tes cours. Progresse à chaque séance.";
const DESCRIPTION = "Prépare le BEPC et le BAC en Côte d’Ivoire : cours, exercices, annales et tuteur IA étape par étape, avec un espace de suivi pour les parents.";
export const metadata: Metadata = {
  title: TITRE + " | L’École Ivoirienne",
  description: DESCRIPTION,
  alternates: { canonical: RACINE },
  openGraph: {
    type: "website", locale: "fr_CI", url: RACINE, siteName: "L’École Ivoirienne",
    title: TITRE, description: DESCRIPTION,
    images: [{ url: new URL("pwa/lei-512.png",RACINE).href, width: 512, height: 512, alt: "Logo de L’École Ivoirienne" }],
  },
};

const MATIERES = [
  ["maths","Mathématiques","S’entraîner à calculer, à raisonner et à expliquer une solution."],
  ["physique-chimie","Physique-Chimie","Relier les lois du cours à un exercice, avec les bonnes unités."],
  ["svt","SVT","Expliquer le vivant et l’environnement à partir d’un schéma ou d’un document."],
  ["francais","Français","Lire un texte, argumenter et améliorer sa rédaction."],
  ["histoire-geographie","Histoire-Géographie","Situer les événements et interpréter les documents."],
  ["philosophie","Philosophie","Clarifier une notion et construire une argumentation."],
  ["anglais","Anglais","Comprendre un texte et s’exprimer avec des phrases claires."],
  ["allemand","Allemand","Réviser le vocabulaire, la grammaire et l’expression."],
  ["espagnol","Espagnol","S’entraîner à comprendre et à s’exprimer dans des situations courantes."],
  ["edhc","EDHC","Comprendre les droits, les devoirs et la vie citoyenne."],
] as const;

const TYPES: Record<string,string> = { cours:"Cours", exercice:"Exercice", annale:"Annale", corrige:"Corrigé", examen_blanc:"Examen blanc", fiche:"Fiche", programme:"Programme" };
const somme = new Intl.NumberFormat("fr-FR");

export default async function Home() {
  const [{copy,citations},supabase,bibliotheque,avis] = await Promise.all([
    getSiteConfig(),createClient(),bibliothequeOuverte(),obtenirResumeAvis().catch(() => null),
  ]);
  const [regles,forfaits,ressources] = await Promise.all([
    supabase.from("tier_limits").select("tier,ai_questions_per_day,school_tokens_per_day,quizzes_per_day,max_children,can_download,detailed_ai,full_dashboard"),
    supabase.from("plans").select("id,tier,period,price_xof,duration_days").in("tier",["standard","premium"]).eq("active",true).order("duration_days"),
    supabase.from("resources").select("id,title,type,levels(name),subjects(name)").eq("published",true).order("created_at",{ascending:false}).limit(6),
  ]);
  const limites = (regles.data ?? []) as LimitesOffre[];
  const plans = (forfaits.data ?? []) as ForfaitPublic[];
  const estGratuit = limites.find((l) => l.tier === "gratuit");
  const maximumEnfants = Math.max(0,...limites.map((l) => l.max_children).filter((n) => Number.isSafeInteger(n) && n > 0));
  const mensuelsStandard = plans.filter((p)=>p.tier==="standard"&&p.period==="mois");
  const standard = mensuelsStandard.length ? Math.min(...mensuelsStandard.map((p)=>p.price_xof)) : null;
  const note = avis?.visible && avis.nombreAvis > 0 ? avis.totalEtoiles / avis.nombreAvis : null;
  const noteVisible = typeof note === "number" && Number.isFinite(note) && note >= 1 && note <= 5
    ? new Intl.NumberFormat("fr-CI", {maximumFractionDigits:1}).format(note) : null;
  const val = (cle: keyof typeof DEFAULT_HOME_COPY, texte: string) => copy[cle] === DEFAULT_HOME_COPY[cle] ? texte : copy[cle];
  const accroche = copy.heroTitle === TITRE ? ACCROCHE : val("heroTitle", ACCROCHE);
  const cta = val("studentCta","Commencer gratuitement");
  const nomLie = (v: unknown) => ([v].flat()[0] as { name?:string } | null)?.name;

  return (
    <div className="lei-public">
      <header className="lei-public-header">
        <div className="lei-public-wrap lei-public-header-inner">
          <Link href="/" className="lei-public-brand" aria-label="L’École Ivoirienne, accueil">
            <MarqueEcole taille={32} /><span>L’École Ivoirienne</span><i className="lei-public-flag" role="img" aria-label="Côte d’Ivoire" />
          </Link>
          <nav className="lei-public-nav" aria-label="Navigation principale">
            <a href="#niveaux">Niveaux</a><a href="#matieres">Matières</a><a href="#tarifs">Tarifs</a><a href="#parents">Parents</a>
          </nav>
          <div className="lei-public-header-actions">
            <Link href="/connexion" className="lei-public-button is-outline">Connexion</Link>
            <Link href="/inscription-eleve" className="lei-public-button is-primary">Commencer</Link>
          </div>
        </div>
      </header>

      <main className="lei-public-wrap">
        <section className="lei-public-hero" aria-labelledby="accueil-titre">
          <div className="lei-public-hero-copy">
            <p className="lei-public-pill lei-public-hero-pill">
              {noteVisible ? <><Star size={15} aria-hidden="true" /> Note {noteVisible}/5 <span aria-hidden="true">·</span> </> : null}
              Du collège au lycée <span aria-hidden="true">·</span> Programme ivoirien
            </p>
            <h1 id="accueil-titre">{accroche}</h1>
            <p className="lei-public-hero-intro">{val("heroSubtitle",bibliotheque
              ? "Retrouve les leçons de ta classe, entraîne-toi et pose tes questions à Athena. Ton tuteur t’explique pas à pas."
              : "Entraîne-toi avec des exercices de ta classe et pose tes questions à Athena, ton tuteur.")}</p>
            <div className="lei-public-actions">
              <Link href="/inscription-eleve" className="lei-public-button is-primary">{cta} <ArrowRight size={18} aria-hidden="true" /></Link>
              <Link href="/parent" className="lei-public-button is-outline">Espace Parent</Link>
            </div>
            {estGratuit?.school_tokens_per_day != null ? <p className="lei-public-free">{somme.format(estGratuit.school_tokens_per_day)} tokens par jour pour le tuteur sur l’offre Gratuit.</p> : null}
            <a className="lei-public-textlink" href="#installation-home"><Smartphone size={18} aria-hidden="true" /> Installer l’application sur mon téléphone</a>
          </div>

          <aside className="lei-public-phone" aria-label="Exemple pédagogique de maths de 3e">
            <header><MessageCircle size={21} aria-hidden="true" /><div><strong>Un exercice avec Athena</strong><span>Exemple de maths · 3e</span></div></header>
            <div className="lei-public-phone-screen">
              <p className="lei-public-bubble is-question">3 mangues et 2 avocats coûtent 1 100 F. 1 mangue et 2 avocats coûtent 700 F. Quel est le prix d’une mangue ?</p>
              <div className="lei-public-bubble is-answer">
                <p><strong>Étape 1.</strong> On retire le prix du deuxième panier au premier : il reste 2 mangues.</p>
                <p><strong>Étape 2.</strong> 1 100 − 700 = 400 F pour ces 2 mangues.</p>
                <p><strong>Résultat : 200 FCFA la mangue.</strong></p>
              </div>
            </div>
          </aside>
        </section>

        <div className="lei-public-install"><InstallerApplication placement="home" /></div>

        <section id="niveaux" className="lei-public-section" aria-labelledby="niveaux-titre">
          <div className="lei-public-heading">
            <span className="lei-public-kicker">Réviser par niveau</span>
            <h2 id="niveaux-titre">Choisis ton examen</h2>
            <p>Le contenu disponible dépend de ta classe, de ta série et de ton offre.</p>
          </div>
          <div className="lei-public-exam-grid">
            <article className="lei-public-card lei-public-exam">
              <span className="lei-public-icon"><BookOpen size={23} aria-hidden="true" /></span>
              <h3>3e · BEPC</h3>
              <p>Revois les notions clés et entraîne-toi avec les exercices, quiz et annales publiés pour la 3e.</p>
              <a className="lei-public-textlink" href="#programme-3e">Voir le programme 3e <ArrowRight size={17} aria-hidden="true" /></a>
            </article>
            <article className="lei-public-card lei-public-exam">
              <span className="lei-public-icon"><GraduationCap size={23} aria-hidden="true" /></span>
              <h3>Terminale · BAC</h3>
              <p>Retrouve les matières de ta série et les annales disponibles pour cibler tes révisions.</p>
              <a className="lei-public-textlink" href="#programme-terminale">Voir le programme Terminale <ArrowRight size={17} aria-hidden="true" /></a>
            </article>
            <article className="lei-public-card lei-public-exam">
              <span className="lei-public-icon is-gold"><Trophy size={23} aria-hidden="true" /></span>
              <h3>Prépa Concours <span className="lei-public-pill">Bientôt</span></h3>
              <p>La préparation est en cours. Tu peux demander à être prévenu de son ouverture.</p>
              <a className="lei-public-textlink" href={lienWhatsApp("Bonjour, je souhaite être prévenu à l’ouverture de la Prépa Concours.")} target="_blank" rel="noopener noreferrer">Être prévenu à l’ouverture <ArrowRight size={17} aria-hidden="true" /><span className="sr-only"> (WhatsApp)</span></a>
            </article>
          </div>
          <div className="lei-public-programmes">
            <article id="programme-3e" className="lei-public-card">
              <h3>Repères de 3e · BEPC</h3>
              <p>En maths, retrouve par exemple Thalès, le triangle rectangle et les équations. En français, travaille la compréhension et la rédaction. Les leçons et entraînements s’affichent selon les publications de ta classe.</p>
              <Link href="/eleve/bibliotheque" className="lei-public-textlink">Accéder à ma bibliothèque</Link>
            </article>
            <article id="programme-terminale" className="lei-public-card">
              <h3>Repères de Terminale · BAC</h3>
              <p>Les matières varient selon la série. En Terminale D, par exemple, les révisions en maths incluent les suites et les fonctions. Ton espace te donne accès aux ressources autorisées pour ta série.</p>
              <Link href="/eleve/bibliotheque" className="lei-public-textlink">Accéder à ma bibliothèque</Link>
            </article>
          </div>
        </section>

        <section id="matieres" className="lei-public-section" aria-labelledby="matieres-titre">
          <div className="lei-public-heading">
            <span className="lei-public-kicker">Par matière</span><h2 id="matieres-titre">Matières couvertes</h2>
            <p>Les notions ci-dessous illustrent les révisions possibles selon la classe et les contenus déjà publiés.</p>
          </div>
          <nav className="lei-public-subject-nav" aria-label="Accès rapide aux matières">{MATIERES.map(([id,titre]) => <a key={id} href={"#matiere-" + id}>{titre}</a>)}</nav>
          <div className="lei-public-subject-grid">
            {MATIERES.map(([id,titre,texte]) => <article className="lei-public-card lei-public-subject" id={"matiere-" + id} key={id}><h3>{titre}</h3><p>{texte}</p></article>)}
          </div>
          {ressources.data?.length ? (
            <details className="lei-public-card lei-public-resources">
              <summary>Voir des ressources déjà publiées</summary>
              <ul>
                {ressources.data.map((r) => <li key={r.id}>
                  <Link href={"/eleve/bibliotheque?ressource="+encodeURIComponent(r.id)+"#ressource-"+encodeURIComponent(r.id)}>{r.title}</Link>
                  <small>{[TYPES[r.type],nomLie(r.levels),nomLie(r.subjects)].filter(Boolean).join(" · ")}</small>
                </li>)}
              </ul>
              <p>Le contenu complet s’ouvre après connexion selon le niveau et l’offre.</p>
            </details>
          ) : null}
        </section>

        <section id="fonctionnement" className="lei-public-section" aria-labelledby="comment-titre">
          <div className="lei-public-heading"><span className="lei-public-kicker">Trois étapes</span><h2 id="comment-titre">Comment ça marche ?</h2></div>
          <ol className="lei-public-steps">
            <li><span>1</span><div><h3>Pose ta question ou choisis un cours</h3><p>Retrouve les ressources disponibles pour ta classe.</p></div></li>
            <li><span>2</span><div><h3>Comprends étape par étape</h3><p>Le tuteur est conçu pour expliquer le raisonnement, à ton niveau, lorsqu’il est disponible sur ton compte.</p></div></li>
            <li><span>3</span><div><h3>Entraîne-toi à ton rythme</h3><p>Utilise les quiz, les annales et les documents disponibles avec ta formule.</p></div></li>
          </ol>
          <p className="lei-public-muted">Photo d’exercice : bientôt disponible sur l’application.</p>
        </section>

        <section id="parents" className="lei-public-parents" aria-labelledby="parents-titre">
          <div>
            <p className="lei-public-kicker"><UsersRound size={18} aria-hidden="true" /> Espace Parent</p>
            <h2 id="parents-titre">Parents : suivez les révisions de votre enfant</h2>
            <ul>
              <li><CircleCheck size={18} aria-hidden="true" /> Un compte parent séparé de celui de l’élève.</li>
              <li><CircleCheck size={18} aria-hidden="true" /> Le travail de la semaine et les résultats disponibles.</li>
              {maximumEnfants ? <li><CircleCheck size={18} aria-hidden="true" /> Jusqu’à {maximumEnfants} enfants selon la formule.</li> : null}
            </ul>
          </div>
          <div>
            <Link href="/inscription" className="lei-public-button is-white">{val("parentCta","Créer un compte parent")}</Link>
            {standard !== null ? <p>L’offre Standard au mois démarre à {somme.format(standard)} FCFA.</p> : null}
          </div>
        </section>

        <TarifsAccueil limites={limites} plans={plans} bibliotheque={bibliotheque} />

        <section className="lei-public-section" id="confiance" aria-labelledby="confiance-titre">
          <div className="lei-public-heading"><span className="lei-public-kicker">Avis et confiance</span><h2 id="confiance-titre">Les réponses aux questions fréquentes</h2></div>
          <div className="lei-public-trust">
            <div className="lei-public-card lei-public-review">
              <h3>Avis des utilisateurs</h3>
              {noteVisible ? <p className="lei-public-rating"><Star size={24} fill="currentColor" aria-hidden="true" /> <strong>{noteVisible}/5</strong></p> : null}
              {noteVisible && avis ? <p>Sur {somme.format(avis.nombreAvis)} note{avis.nombreAvis > 1 ? "s" : ""} reçue{avis.nombreAvis > 1 ? "s" : ""}.</p> : <p>Tu peux donner ton avis ; c’est facultatif.</p>}
              <NoterEtoiles />
            </div>
            <div className="lei-public-faq">
              <details><summary>Est-ce conforme au programme ivoirien ?</summary><p>Les ressources sont organisées par classe et série selon le programme ivoirien. Les contenus qui n’ont pas encore été publiés ne sont pas affichés comme disponibles.</p></details>
              <details><summary>Comment payer ?</summary><p>Choisis un forfait dans les tarifs. Le total et les moyens de paiement disponibles s’affichent à l’étape de paiement. Tu peux quitter sans payer avant de confirmer.</p></details>
              <details><summary>Puis-je suivre mon enfant ?</summary><p>Oui. Avec un compte parent séparé, tu peux relier ton enfant et consulter ses résultats et sa progression quand des données sont disponibles.</p></details>
              <details><summary>Puis-je annuler ?</summary><p>Il n’y a pas de reconduction automatique. Après paiement, le forfait reste actif jusqu’à expiration. Pour un souci avec un paiement, contacte L’École Ivoirienne.</p></details>
            </div>
          </div>
          {citations.length ? <div className="lei-public-citations">{citations.map((q) => (
            <figure key={q.id}><blockquote>{q.citation}</blockquote>{q.attribution ? <figcaption>{q.attribution}</figcaption> : null}</figure>
          ))}</div> : null}
        </section>

        <section className="lei-public-closing" aria-labelledby="closing-titre">
          <div><span className="lei-public-kicker">À toi de jouer</span><h2 id="closing-titre">{val("closingTitle","Prêt à réussir ton prochain devoir ?")}</h2></div>
          <Link href="/inscription-eleve" className="lei-public-button is-primary">{val("closingCta","Créer mon compte gratuit")} <ArrowRight size={18} aria-hidden="true" /></Link>
        </section>
      </main>

      <footer className="lei-public-footer">
        <div className="lei-public-wrap">
          <p>© {new Date().getFullYear()} L’École Ivoirienne</p>
          <nav aria-label="Liens de pied de page">
            <Link href="/">Accueil</Link><a href="#programme-3e">3e · BEPC</a><a href="#programme-terminale">Terminale · BAC</a><a href="#tarifs">Tarifs</a>
            <Link href="/connexion?retour=%2Feleve">Connexion Élève</Link><Link href="/connexion?retour=%2Fparent">Connexion Parent</Link>
            <a href={lienWhatsApp()} target="_blank" rel="noopener noreferrer">Contact · {WHATSAPP_AFFICHE}</a>
            <LiensLegaux />
          </nav>
        </div>
      </footer>
    </div>
  );
}
