import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bell, BookOpen, ChevronRight, ClipboardList, GraduationCap, History, MessageCircle, Trophy } from "lucide-react";
import { lienWhatsApp } from "@/lib/contact";
import MatieresAccueil from "./MatieresAccueil";

type Donnees = {
  niveau?: string;
  prenom?: string;
  matieres: { id: number; name: string; court: string }[];
  revision?: { id: number | string; title: string | null } | null;
};

const parcours = [
  { code: "bepc", titre: "3e · BEPC", texte: "Cours, exercices et annales", Icone: BookOpen },
  { code: "bac", titre: "Terminale · BAC", texte: "Toutes séries, annales corrigées", Icone: GraduationCap },
];

export default function AccueilEleve({ niveau, prenom, matieres, revision }: Donnees) {
  const terminale = /^terminale/i.test(niveau ?? "");
  const troisieme = /troisi[eè]me|^3e\b|^3ème\b/i.test(niveau ?? "");
  return (
    <div className="lei-home">
      <header className="lei-home-top">
        <div className="lei-home-top-inner">
          <Link href="/eleve" className="lei-home-brand">
            <Image src="/logo-ecole.png" alt="" width={245} height={256} className="lei-home-logo" />
            <span>L’École Ivoirienne</span>
            <span className="lei-flag" role="img" aria-label="Côte d’Ivoire" />
          </Link>
          <Link href="/eleve/messages" className="lei-home-bell" aria-label="Notifications et messages">
            <Bell size={21} strokeWidth={1.85} aria-hidden="true" />
          </Link>
        </div>
      </header>
      <div className="lei-home-content">
        <section className="lei-home-welcome" aria-labelledby="lei-home-titre">
          <span className="lei-level">Niveau : {niveau || "non renseigné"}</span>
          <h1 id="lei-home-titre">Bonjour{prenom ? " " + prenom : ""}, prêt à réviser ?</h1>
          <div className="lei-home-quick">
            <Link href="/eleve/tuteur" className="lei-home-primary"><MessageCircle size={18} aria-hidden="true" /> Parler au tuteur</Link>
            <Link href="/eleve/bibliotheque?type=exercice" className="lei-home-secondary"><ClipboardList size={18} aria-hidden="true" /> Exercices</Link>
          </div>
        </section>

        <section className="lei-home-section lei-home-parcours" aria-labelledby="lei-parcours-titre">
          <h2 id="lei-parcours-titre">Parcours de révision</h2>
          <div className="lei-path-list">
            {parcours.map(({ code, titre, texte, Icone }) => (
              <Link
                key={code}
                href={(code === "bepc" ? troisieme : terminale) ? "/eleve/bibliotheque" : "/eleve/parcours?examen=" + code}
                className="lei-path-card"
              >
                <span className="lei-home-tile"><Icone size={22} aria-hidden="true" strokeWidth={1.65} /></span>
                <span className="lei-path-copy"><strong>{titre}</strong><span>{texte}</span></span>
                <ChevronRight size={19} aria-hidden="true" className="lei-path-arrow" />
              </Link>
            ))}
            <div className="lei-path-card lei-path-closed">
              <span className="lei-home-tile is-gold"><Trophy size={21} strokeWidth={1.7} aria-hidden="true" /></span>
              <div className="lei-path-copy"><strong>Prépa Concours</strong><span>La préparation n’est pas encore ouverte.</span></div>
              <span className="lei-coming-soon">Bientôt</span>
              <a className="lei-home-inline" href={lienWhatsApp("Bonjour, je souhaite être prévenu à l’ouverture de la Prépa Concours de L’École Ivoirienne.")} target="_blank" rel="noopener noreferrer">
                Être prévenu à l’ouverture <ArrowRight size={17} aria-hidden="true" />
                <span className="sr-only"> (ouvre WhatsApp)</span>
              </a>
            </div>
          </div>
        </section>

        <MatieresAccueil matieres={matieres} />

        <section className="lei-home-section lei-home-reprise" aria-labelledby="lei-reprise-titre">
          <h2 id="lei-reprise-titre">Dernière révision</h2>
          <Link href={revision ? "/eleve/tuteur?c=" + encodeURIComponent(String(revision.id)) : "/eleve/bibliotheque"} className="lei-path-card">
            <span className="lei-home-tile"><History size={21} strokeWidth={1.7} aria-hidden="true" /></span>
            <span className="lei-path-copy">
              <strong>{revision ? (revision.title || "Dernière question au tuteur") : "Commencer une révision"}</strong>
              <span>{revision ? "Reprendre ma conversation" : "Tes révisions au tuteur apparaîtront ici."}</span>
            </span>
            <ChevronRight size={19} className="lei-path-arrow" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
}
