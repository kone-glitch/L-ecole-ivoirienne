"use client";

import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { lienWhatsApp } from "@/lib/contact";

// Visible pour les visiteurs ; masqué dans l'admin et les espaces connectés
const MASQUE = ["/admin", "/eleve", "/parent", "/paiement", "/design"];

export default function WhatsAppBouton() {
  const chemin = usePathname() ?? "/";
  if (MASQUE.some((prefixe) => chemin.startsWith(prefixe))) return null;
  return (
    <a
      className="whatsapp-flottant"
      href={lienWhatsApp()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Plus d’infos sur WhatsApp"
    >
      <MessageCircle size={22} aria-hidden="true" />
      <span>Plus d’infos</span>
    </a>
  );
}
