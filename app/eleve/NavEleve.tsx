"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, CreditCard, History, LogOut, Menu, MessageCirclePlus, Settings, X } from "lucide-react";
import { seDeconnecter } from "../actions";

const ICONES = [BookOpen, History, CreditCard, Settings];

export default function NavEleve({
  liens,
  nom,
  conversations,
}: {
  liens: { href: string; nom: string }[];
  nom: string;
  conversations: { id: number | string; title: string | null; created_at: string }[];
}) {
  const chemin = usePathname();
  const [ouvert, setOuvert] = useState(false);
  const boutonMenu = useRef<HTMLButtonElement>(null);
  const panneauMenu = useRef<HTMLElement>(null);

  useEffect(() => setOuvert(false), [chemin]);

  useEffect(() => {
    if (!ouvert) return;
    const overflowPrecedent = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panneauMenu.current?.querySelector<HTMLElement>("a, button")?.focus();
    const fermerAvecEchap = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOuvert(false);
      boutonMenu.current?.focus();
    };
    window.addEventListener("keydown", fermerAvecEchap);
    return () => {
      document.body.style.overflow = overflowPrecedent;
      window.removeEventListener("keydown", fermerAvecEchap);
    };
  }, [ouvert]);

  const actif = (href: string) => chemin.startsWith(href);
  const tuteurActif = chemin.startsWith("/eleve/tuteur");

  return (
    <>
      <button
        type="button"
        className="student-menu-toggle"
        ref={boutonMenu}
        aria-label={ouvert ? "Fermer la navigation" : "Ouvrir la navigation"}
        aria-controls="student-sidebar"
        aria-expanded={ouvert}
        onClick={() => setOuvert((value) => !value)}
      >
        {ouvert ? <X size={20} /> : <Menu size={20} />}
      </button>

      {ouvert ? (
        <button
          type="button"
          className="student-nav-backdrop"
          aria-label="Fermer la navigation"
          onClick={() => {
            setOuvert(false);
            boutonMenu.current?.focus();
          }}
        />
      ) : null}

      <aside
        id="student-sidebar"
        ref={panneauMenu}
        className={`student-sidebar${ouvert ? " is-open" : ""}`}
        aria-label="Espace élève"
      >
        <Link href="/eleve" className="student-brand">
          <Image src="/logo.png" alt="École Ivoirienne" width={160} height={80} priority />
          <span>
            <strong>L’ÉCOLE IVOIRIENNE</strong>
            <small>Espace élève</small>
          </span>
        </Link>

        <Link
          href="/eleve/tuteur"
          className={`student-new-chat${tuteurActif && chemin === "/eleve/tuteur" ? " is-active" : ""}`}
          onClick={() => setOuvert(false)}
        >
          <MessageCirclePlus size={18} aria-hidden="true" /> Nouvelle conversation
        </Link>

        <div className="student-sidebar-scroll">
          <p className="student-nav-heading">RÉCENT</p>
          {conversations.length > 0 ? (
            <nav className="student-recent-conversations" aria-label="Conversations récentes">
              {conversations.map((conversation) => (
                <Link
                  key={conversation.id}
                  href={`/eleve/tuteur?c=${conversation.id}`}
                  className="student-recent-conversation"
                  onClick={() => setOuvert(false)}
                >
                  <span>{conversation.title || "Nouvelle conversation"}</span>
                </Link>
              ))}
            </nav>
          ) : (
            <p className="student-no-recent">Tes conversations apparaîtront ici.</p>
          )}

          <p className="student-nav-heading student-nav-heading-secondary">ESPACE ÉLÈVE</p>
          <nav className="student-nav-list" aria-label="Rubriques élève">
            {liens.map((lien, index) => {
              const Icone = ICONES[index] ?? BookOpen;
              const selectionne = actif(lien.href);
              return (
                <Link
                  key={lien.href}
                  href={lien.href}
                  aria-current={selectionne ? "page" : undefined}
                  className={`student-nav-link${selectionne ? " is-active" : ""}`}
                  onClick={() => setOuvert(false)}
                >
                  <Icone size={19} strokeWidth={1.9} aria-hidden="true" />
                  <span>{lien.nom}</span>
                  {selectionne ? <span className="student-nav-dot" aria-hidden="true" /> : null}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="student-sidebar-footer">
          <div className="student-user-mark" aria-hidden="true">
            {(nom || "É").slice(0, 1).toLocaleUpperCase("fr-FR")}
          </div>
          <div className="student-user-name">
            <span>Connecté comme</span>
            <strong>{nom || "Élève"}</strong>
          </div>
          <form action={seDeconnecter}>
            <button type="submit" className="student-logout" aria-label="Déconnexion" title="Déconnexion">
              <LogOut size={18} aria-hidden="true" />
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
