"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  BrainCircuit,
  CreditCard,
  GraduationCap,
  FileText,
  Menu,
  MessagesSquare,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Shield,
  Star,
  UsersRound,
  X,
} from "lucide-react";
import { hasAdminPermission, type AdminPermission } from "@/lib/admin-permissions";

const LIENS = [
  { href: "/admin", nom: "Contenus", icone: BookOpen, permission: "content:manage" },
  { href: "/admin/connaissances", nom: "Connaissances IA", icone: BrainCircuit, permission: "knowledge:manage" },
  { href: "/admin/conversations", nom: "Conversations", icone: MessagesSquare, permission: "conversations:read" },
  { href: "/admin/utilisateurs", nom: "Utilisateurs", icone: UsersRound, permission: "users:read" },
  { href: "/admin/familles", nom: "Familles", icone: GraduationCap, permission: "families:read" },
  { href: "/admin/offres", nom: "Offres et prix", icone: CreditCard, principal: true },
  { href: "/admin/avis", nom: "Avis", icone: Star, permission: "reviews:manage" },
  { href: "/admin/statistiques", nom: "Statistiques", icone: BarChart3, permission: "stats:read" },
  { href: "/admin/identite", nom: "Identité visuelle", icone: Palette, principal: true },
  { href: "/admin/textes", nom: "Textes du site", icone: FileText, principal: true },
  { href: "/admin/securite", nom: "Accès administrateurs", icone: Shield, principal: true },
  { href: "/admin/journal", nom: "Journal de sécurité", icone: ScrollText, principal: true },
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

  useEffect(() => {
    setMobileOuvert(false);
  }, [chemin]);

  function estActive(href: string) {
    return href === "/admin" ? chemin === href : chemin.startsWith(href);
  }

  return (
    <>
      <button
        type="button"
        className="admin-mobile-trigger"
        aria-label={mobileOuvert ? "Fermer le menu" : "Ouvrir le menu"}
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
          onClick={() => setMobileOuvert(false)}
        />
      )}

      <aside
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

        <p className="admin-nav-caption">MENU PRINCIPAL</p>

        <nav className="admin-nav-list" aria-label="Rubriques admin">
          {LIENS.filter((lien) =>
            lien.principal ? isPrincipal : hasAdminPermission(permissions, lien.permission as AdminPermission),
          ).map((lien) => {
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
        </nav>

        <div className="admin-sidebar-bottom">
          <div className="admin-sidebar-bottom-content">{children}</div>
        </div>
      </aside>
    </>
  );
}

