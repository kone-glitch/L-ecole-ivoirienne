import Link from "next/link";
import { Bell, BookOpen, ChevronRight, ClipboardList, GraduationCap, History, MessageCircle, Trophy, UserRound } from "lucide-react";
import { lienWhatsApp } from "@/lib/contact";
import type { ParcoursScolaire } from "@/lib/parcours-scolaire";
import MatieresAccueil from "./MatieresAccueil";

type Donnees = {
  niveau?: string;
  parcours: ParcoursScolaire | null;
  prenom?: string;
  matieres: { id: number; name: string; court: string }[];
  revision?: { id: number | string; title: string | null } | null;
};

export default function AccueilEleve({ niveau, parcours, prenom, matieres, revision }: Donnees) {
  const IconeParcours = parcours === "bac" ? GraduationCap : BookOpen;
  const titreParcours = parcours === "bepc" ? "3e · BEPC" : parcours === "bac" ? `${niveau} · BAC` : "Ma bibliothèque";
  return (
    <div className="lei-home lei-home-maquette">
      <header className="lei-home-top">
        <div className="lei-home-top-inner">
          <Link href="/eleve" className="lei-home-brand">
            <span className="lei-flag" role="img" aria-label="Côte d’Ivoire" />
            <span className="lei-home-brand-copy">
              <span>L’École Ivoirienne</span>
              <small>Programme ivoirien</small>
            </span>
          </Link>
          <Link href="/eleve/messages" className="lei-home-bell" aria-label="Notifications et messages">
            <Bell size={21} strokeWidth={1.85} aria-hidden="true" />
          </Link>
        </div>
      </header>
      <div className="lei-home-content">
        <section className="lei-home-welcome" aria-labelledby="lei-home-titre">
          <div className="lei-home-hello">
            <div>
              <h1 id="lei-home-titre">Bonjour{prenom ? " " + prenom : ""},<br /> prêt à réviser ?</h1>
              <span className="lei-level">Niveau : {niveau || "non renseigné"}</span>
            </div>
            <Link href="/eleve/parametres" className="lei-home-profile" aria-label="Mon profil">
              <UserRound size={24} strokeWidth={1.65} aria-hidden="true" />
            </Link>
          </div>
          <div className="lei-home-quick">
            <Link href="/eleve/tuteur" className="lei-home-primary"><MessageCircle size={18} aria-hidden="true" /> Parler au tuteur</Link>
            <Link href="/eleve/bibliotheque?type=exercice" className="lei-home-secondary"><ClipboardList size={18} aria-hidden="true" /> Exercices</Link>
          </div>
        </section>

        <section className="lei-home-section lei-home-parcours" aria-labelledby="lei-parcours-titre">
          <h2 id="lei-parcours-titre">Parcours de révision</h2>
          <div className="lei-path-list">
            <Link href="/eleve/bibliotheque" className="lei-path-card lei-path-current">
              <span className="lei-home-tile"><IconeParcours size={22} aria-hidden="true" strokeWidth={1.65} /></span>
              <span className="lei-path-copy"><strong>{titreParcours}</strong><span>Ressources de ta classe</span></span>
              <ChevronRight size={19} aria-hidden="true" className="lei-path-arrow" />
            </Link>
            <a className="lei-path-card lei-path-notice"
              href={lienWhatsApp("Bonjour, je souhaite être prévenu à l’ouverture de la Prépa Concours de L’École Ivoirienne.")}
              target="_blank" rel="noopener noreferrer">
              <span className="lei-home-tile is-gold"><Trophy size={21} strokeWidth={1.7} aria-hidden="true" /></span>
              <span className="lei-path-copy">
                <span className="lei-path-notice-label"><strong>Prépa Concours</strong><span className="lei-coming-soon">Bientôt</span></span>
                <span>Être prévenu à l’ouverture<span className="sr-only"> (ouvre WhatsApp)</span></span>
              </span>
              <ChevronRight size={19} aria-hidden="true" className="lei-path-arrow" />
            </a>
          </div>
        </section>

        <MatieresAccueil matieres={matieres} />

        <section className="lei-home-section lei-home-reprise" aria-labelledby="lei-reprise-titre">
          <h2 id="lei-reprise-titre" className="sr-only">Dernière révision</h2>
          <Link href={revision ? "/eleve/tuteur?c=" + encodeURIComponent(String(revision.id)) : "/eleve/bibliotheque"} className="lei-path-card">
            <span className="lei-home-tile"><History size={21} strokeWidth={1.7} aria-hidden="true" /></span>
            <span className="lei-path-copy">
              <strong>Dernière révision</strong>
              <span>{revision ? (revision.title || "Reprendre ma conversation") : "Commencer une révision"}</span>
            </span>
            <ChevronRight size={19} className="lei-path-arrow" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
}
