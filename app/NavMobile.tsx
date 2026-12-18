"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ClipboardList, House, MessageCircle, UserRound, Users } from "lucide-react";

const eleve = [
  { titre: "Accueil", href: "/eleve", Icone: House, chemins: [] },
  { titre: "Exercices", href: "/eleve/bibliotheque?type=exercice", Icone: ClipboardList, chemins: ["/eleve/bibliotheque", "/eleve/cours", "/eleve/quiz", "/eleve/examens"] },
  { titre: "Tuteur IA", href: "/eleve/tuteur", Icone: MessageCircle, chemins: ["/eleve/tuteur", "/eleve/historique"] },
  { titre: "Parent", href: "/connexion?retour=%2Fparent", Icone: Users, chemins: [] },
  { titre: "Profil", href: "/eleve/parametres", Icone: UserRound, chemins: ["/eleve/parametres", "/eleve/offres", "/eleve/parrainage"] },
];

const parent = [
  { titre: "Accueil", href: "/parent", Icone: House, chemins: [] },
  { titre: "Résultats", href: "/parent/resultats", Icone: ClipboardList, chemins: ["/parent/resultats", "/parent/historique"] },
  { titre: "Messages", href: "/parent/messages", Icone: Bell, chemins: ["/parent/messages"] },
  { titre: "Profil", href: "/parent/parametres", Icone: UserRound, chemins: ["/parent/parametres", "/parent/offres", "/parent/parrainage"] },
];

export default function NavMobile({ espace }: { espace: "eleve" | "parent" }) {
  const chemin = usePathname();
  const liens = espace === "eleve" ? eleve : parent;
  return (
    <nav className="lei-mobile-nav" aria-label={espace === "eleve" ? "Navigation élève" : "Navigation parent"}>
      {liens.map(({ titre, href, Icone, chemins }) => {
        const actif = chemin === href || chemins.some((p) => chemin === p || chemin.startsWith(p + "/"));
        return (
          <Link key={href} href={href} aria-current={actif ? "page" : undefined}
            aria-label={titre === "Parent" ? "Se connecter à l’espace parent" : undefined}
            className={actif ? "lei-mobile-tab is-active" : "lei-mobile-tab"}>
            <span className="lei-mobile-tab-icon"><Icone size={21} strokeWidth={1.85} aria-hidden="true" /></span>
            <span>{titre}</span>
          </Link>
        );
      })}
    </nav>
  );
}
