"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavApp({ liens }: { liens: { href: string; nom: string }[] }) {
  const chemin = usePathname();
  const racines = ["/eleve", "/parent"];
  const actif = (href: string) => (racines.includes(href) ? chemin === href : chemin.startsWith(href));
  return (
    <nav aria-label="Navigation" className="order-3 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
      {liens.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={actif(l.href) ? "page" : undefined}
          className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold ${actif(l.href) ? "bg-vert-ci text-white" : "text-encre hover:bg-white/70"}`}
        >
          {l.nom}
        </Link>
      ))}
    </nav>
  );
}
