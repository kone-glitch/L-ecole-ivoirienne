"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";

export default function NavApp({ liens, nonLus = 0 }: { liens: { href: string; nom: string }[]; nonLus?: number }) {
  const chemin = usePathname();
  const [ouvert, setOuvert] = useState(false);
  const racines = ["/eleve", "/parent"];
  const actif = (href: string) => (racines.includes(href) ? chemin === href : chemin.startsWith(href));

  useEffect(() => {
    setOuvert(false);
  }, [chemin]);

  useEffect(() => {
    if (!ouvert) return;
    const fermerAvecEchap = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOuvert(false);
    };
    window.addEventListener("keydown", fermerAvecEchap);
    return () => window.removeEventListener("keydown", fermerAvecEchap);
  }, [ouvert]);

  return (
    <div className="parent-nav-wrap order-3 md:order-none md:w-auto">
      <button
        type="button"
        className="parent-nav-toggle"
        aria-controls="parent-primary-navigation"
        aria-expanded={ouvert}
        onClick={() => setOuvert((value) => !value)}
      >
        {ouvert ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        <span>{ouvert ? "Fermer le menu" : "Menu"}</span>
      </button>
      <nav
        id="parent-primary-navigation"
        aria-label="Navigation parent"
        className={"parent-nav" + (ouvert ? " is-open" : "")}
      >
        {liens.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={actif(l.href) ? "page" : undefined}
            className={`parent-nav-link whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold${actif(l.href) ? " is-active" : ""}`}
            onClick={() => setOuvert(false)}
          >
            {l.nom}
            {nonLus && l.href.endsWith("/messages") ? <span className="messages-compte">{nonLus}<span className="sr-only"> non lus</span></span> : null}
          </Link>
        ))}
      </nav>
    </div>
  );
}
