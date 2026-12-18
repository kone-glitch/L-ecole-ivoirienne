"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Bot,
  BrainCircuit,
  CreditCard,
  Gift,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  LockOpen,
  Medal,
  Mail,
  Menu,
  MessagesSquare,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Quote,
  RefreshCw,
  Sparkles,
  Trophy,
  ScrollText,
  Shield,
  Star,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { hasAdminPermission, type AdminPermission } from "@/lib/admin-permissions";

type Lien = {
  href: string;
  nom: string;
  icone: typeof BookOpen;
  permission?: AdminPermission;
  principal?: boolean;
  tableau?: boolean;
  pourTous?: boolean;
};

const GROUPES: { titre: string; liens: Lien[] }[] = [
  {
    titre: "PILOTAGE",
    liens: [
      { href: "/admin", nom: "Tableau de bord", icone: LayoutDashboard, tableau: true },
      { href: "/admin/statistiques", nom: "Statistiques", icone: BarChart3, permission: "stats:read" },
      { href: "/admin/intelligence", nom: "LEI Intelligence", icone: Bot, principal: true },
    ],
  },
  {
    titre: "VENTES",
    liens: [
      { href: "/admin/paiements", nom: "Paiements", icone: Wallet, principal: true },
      { href: "/admin/offres", nom: "Offres et prix", icone: CreditCard, principal: true },
      { href: "/admin/parrainage", nom: "Parrainage", icone: Gift, principal: true },
      { href: "/admin/special", nom: "LEI Spécial", icone: Sparkles, principal: true },
    ],
  },
  {
    titre: "CONTENUS",
    liens: [
      { href: "/admin/concours", nom: "Prépa Concours", icone: Trophy, principal: true },
      { href: "/admin/lecons", nom: "Leçons", icone: LockOpen, permission: "content:manage" },
      { href: "/admin/bibliotheque", nom: "Bibliothèque", icone: BookOpen, permission: "content:manage" },
      { href: "/admin/quiz", nom: "Quiz et examens", icone: ListChecks, permission: "content:manage" },
      { href: "/admin/classements", nom: "Notes et classements", icone: Medal, permission: "users:read" },
      { href: "/admin/clair", nom: "Synchronisation Clair", icone: RefreshCw, principal: true },
      { href: "/admin/connaissances", nom: "Connaissances IA", icone: BrainCircuit, permission: "knowledge:manage" },
    ],
  },
  {
    titre: "ÉLÈVES ET FAMILLES",
    liens: [
      { href: "/admin/utilisateurs", nom: "Utilisateurs", icone: UsersRound, permission: "users:read" },
      { href: "/admin/messages", nom: "Messages", icone: Mail, permission: "users:manage" },
      { href: "/admin/familles", nom: "Familles", icone: GraduationCap, permission: "families:read" },
      { href: "/admin/conversations", nom: "Conversations", icone: MessagesSquare, permission: "conversations:read" },
      { href: "/admin/signalements", nom: "Signalements du tuteur", icone: Shield, principal: true },
      { href: "/admin/avis", nom: "Avis", icone: Star, permission: "reviews:manage" },
    ],
  },
  {
    titre: "RÉGLAGES",
    liens: [
      { href: "/admin/identite", nom: "Identité visuelle", icone: Palette, principal: true },
      { href: "/admin/citations", nom: "Citations", icone: Quote, principal: true },
      { href: "/admin/securite", nom: "Accès administrateurs", icone: Shield, principal: true },
      { href: "/admin/double-verification", nom: "Double vérification", icone: Shield, pourTous: true },
      { href: "/admin/journal", nom: "Journal de sécurité", icone: ScrollText, principal: true },
    ],
  },
];

export default function NavAdmin({
  children,
  permissions,
  isPrincipal,
}: {
  children?: ReactNode;
  permissions: AdminPermission[];
  isPrincipal: boolean;
}) {
  const chemin = usePathname();
  const [compacte, setCompacte] = useState(false);
  const [mobileOuvert, setMobileOuvert] = useState(false);
  const boutonMenu = useRef<HTMLButtonElement>(null);
  const panneauMenu = useRef<HTMLElement>(null);

  useEffect(() => {
    setMobileOuvert(false);
  }, [chemin]);

  useEffect(() => {
    if (!mobileOuvert) return;
    const overflowPrecedent = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panneauMenu.current?.querySelector<HTMLElement>("a, button")?.focus();
    const fermerAvecEchap = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMobileOuvert(false);
      boutonMenu.current?.focus();
    };
    window.addEventListener("keydown", fermerAvecEchap);
    return () => {
      document.body.style.overflow = overflowPrecedent;
      window.removeEventListener("keydown", fermerAvecEchap);
    };
  }, [mobileOuvert]);

  function visible(lien: Lien) {
    if (lien.pourTous) return true;
    if (lien.principal) return isPrincipal;
    // Le tableau de bord montre des chiffres : mêmes droits que les statistiques
    if (lien.tableau) return isPrincipal || hasAdminPermission(permissions, "stats:read");
    return lien.permission ? hasAdminPermission(permissions, lien.permission) : false;
  }

  function estActive(href: string) {
    return href === "/admin" ? chemin === href : chemin.startsWith(href);
  }

  return (
    <>
      <button
        type="button"
        className="admin-mobile-trigger"
        ref={boutonMenu}
        aria-label={mobileOuvert ? "Fermer le menu" : "Ouvrir le menu"}
        aria-controls="admin-sidebar"
        aria-expanded={mobileOuvert}
        onClick={() => setMobileOuvert((ouvert) => !ouvert)}
      >
        {mobileOuvert ? <X size={21} /> : <Menu size={21} />}
      </button>

      {mobileOuvert && (
        <button
          type="button"
          className="admin-sidebar-backdrop"
          aria-label="Fermer le menu"
          onClick={() => {
            setMobileOuvert(false);
            boutonMenu.current?.focus();
          }}
        />
      )}

      <aside
        id="admin-sidebar"
        ref={panneauMenu}
        className={
          "admin-sidebar" +
          (compacte ? " is-compact" : "") +
          (mobileOuvert ? " is-mobile-open" : "")
        }
        aria-label="Navigation de l’administration"
      >
        <div className="admin-brand">
          <div className="admin-brand-mark" aria-hidden="true">
            <GraduationCap size={23} strokeWidth={2.2} />
          </div>
          <div className="admin-brand-copy">
            <span className="admin-brand-name">L’ÉCOLE IVOIRIENNE</span>
            <span className="admin-brand-subtitle">Administration</span>
          </div>
          <button
            type="button"
            className="admin-sidebar-toggle"
            aria-label={compacte ? "Déployer la barre latérale" : "Réduire la barre latérale"}
            aria-expanded={!compacte}
            title={compacte ? "Déployer le menu" : "Réduire le menu"}
            onClick={() => setCompacte((valeur) => !valeur)}
          >
            {compacte ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        <nav className="admin-nav-list" aria-label="Rubriques admin">
          {GROUPES.map((groupe) => {
            const visibles = groupe.liens.filter(visible);
            if (visibles.length === 0) return null;
            return (
              <div key={groupe.titre} className="admin-nav-group">
                <p className="admin-nav-caption">{groupe.titre}</p>
                {visibles.map((lien) => {
                  const Icone = lien.icone;
                  const active = estActive(lien.href);
                  return (
                    <Link
                      key={lien.href}
                      href={lien.href}
                      title={compacte ? lien.nom : undefined}
                      aria-label={lien.nom}
                      aria-current={active ? "page" : undefined}
                      className={"admin-nav-link" + (active ? " is-active" : "")}
                    >
                      <Icone size={19} strokeWidth={1.9} aria-hidden="true" />
                      <span className="admin-nav-label">{lien.nom}</span>
                      {active && <span className="admin-nav-indicator" aria-hidden="true" />}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="admin-sidebar-bottom">
          <div className="admin-sidebar-bottom-content">{children}</div>
        </div>
      </aside>
    </>
  );
}
