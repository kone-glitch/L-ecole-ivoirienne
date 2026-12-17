"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarClock, CreditCard, Download, Gift, History, ListChecks, LogOut, Mail, NotebookPen, Timer, Menu, MessageCirclePlus, Settings, Trophy, X } from "lucide-react";
import { seDeconnecter } from "../actions";

const ICONES: Record<string, typeof BookOpen> = {
  "/eleve/bibliotheque": BookOpen,
  "/eleve/emploi-du-temps": CalendarClock,
  "/eleve/messages": Mail,
  "/eleve/quiz": ListChecks,
  "/eleve/quiz/resultats": NotebookPen,
  "/eleve/examens": Timer,
  "/eleve/classement": Trophy,
  "/eleve/telechargements": Download,
  "/eleve/historique": History,
  "/eleve/offres": CreditCard,
  "/eleve/parrainage": Gift,
  "/eleve/parametres": Settings,
};

export default function NavEleve({
  nonLus,
  liens,
  nom,
  conversations,
  quota,
}: {
  nonLus: number;
  liens: { href: string; nom: string }[];
  nom: string;
  conversations: { id: number | string; title: string | null; created_at: string }[];
  quota: { utilisees: number; limite: number | null };
}) {
  const chemin = usePathname();
  const [ouvert, setOuvert] = useState(false);
  const [estMobile, setEstMobile] = useState(false);
  const boutonMenu = useRef<HTMLButtonElement>(null);
  const panneauMenu = useRef<HTMLElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const mettreAJour = () => {
      setEstMobile(media.matches);
      if (!media.matches) setOuvert(false);
    };
    mettreAJour();
    media.addEventListener("change", mettreAJour);
    return () => media.removeEventListener("change", mettreAJour);
  }, []);

  useEffect(() => setOuvert(false), [chemin]);

  useEffect(() => {
    if (!ouvert) return;
    const overflowPrecedent = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panneauMenu.current?.querySelector<HTMLElement>("a, button")?.focus();
    const gererClavier = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOuvert(false);
        boutonMenu.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !panneauMenu.current) return;
      const elements = Array.from(
        panneauMenu.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.offsetParent !== null);
      const premier = elements[0];
      const dernier = elements[elements.length - 1];
      if (!premier || !dernier) return;
      if (event.shiftKey && document.activeElement === premier) {
        event.preventDefault();
        dernier.focus();
      } else if (!event.shiftKey && document.activeElement === dernier) {
        event.preventDefault();
        premier.focus();
      }
    };
    window.addEventListener("keydown", gererClavier);
    return () => {
      document.body.style.overflow = overflowPrecedent;
      window.removeEventListener("keydown", gererClavier);
    };
  }, [ouvert]);

  // Le lien le plus précis gagne : le carnet de notes n'allume pas aussi « Quiz ».
  const choisi = liens.map((l) => l.href).filter((h) => chemin.startsWith(h)).sort((a, b) => b.length - a.length)[0];
  const actif = (href: string) => href === choisi;
  const tuteurActif = chemin.startsWith("/eleve/tuteur");
  const avatarInitiales = (nom || "Élève")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot.charAt(0).toLocaleUpperCase("fr-FR"))
    .join("");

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
        aria-hidden={estMobile && !ouvert ? true : undefined}
        inert={estMobile && !ouvert ? true : undefined}
      >
        <button
          type="button"
          className="student-sidebar-close"
          aria-label="Fermer la navigation"
          onClick={() => {
            setOuvert(false);
            boutonMenu.current?.focus();
          }}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <Link href="/eleve" className="student-brand">
          <span className="student-brand-badge"><Image src="/logo-ecole.png" alt="L’École Ivoirienne" width={245} height={256} priority /></span>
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

        {quota.limite && quota.limite > 0 ? (
          <section className="student-sidebar-quota" aria-label="Quota quotidien du tuteur">
            <div className="student-sidebar-quota-heading">
              <span>Quota du tuteur</span>
              <strong>{Math.min(quota.utilisees, quota.limite)}/{quota.limite}</strong>
            </div>
            <div
              className="student-sidebar-quota-track"
              role="progressbar"
              aria-label="Échanges utilisés aujourd’hui"
              aria-valuemin={0}
              aria-valuemax={quota.limite}
              aria-valuenow={Math.min(quota.utilisees, quota.limite)}
            >
              <span style={{ width: `${Math.min(100, Math.max(0, Math.round((quota.utilisees / quota.limite) * 100)))}%` }} />
            </div>
            <small>
              {Math.max(0, quota.limite - quota.utilisees)} échange{quota.limite - quota.utilisees === 1 ? "" : "s"} restant{quota.limite - quota.utilisees === 1 ? "" : "s"} aujourd’hui
            </small>
          </section>
        ) : null}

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
            {liens.map((lien) => {
              const Icone = ICONES[lien.href] ?? BookOpen;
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
                  {nonLus && lien.href === "/eleve/messages" ? <span className="messages-compte">{nonLus}<span className="sr-only"> non lus</span></span> : null}
                  {selectionne ? <span className="student-nav-dot" aria-hidden="true" /> : null}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="student-sidebar-footer">
          <div className="student-user-mark" role="img" aria-label={`Avatar de ${nom || "l’élève"}`}>
            <Image src="/avatars/eleve.svg" alt="" width={96} height={96} className="student-user-avatar-image" />
            <span className="sr-only">{avatarInitiales || "É"}</span>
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

