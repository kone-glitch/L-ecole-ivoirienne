"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, House } from "lucide-react";
import "./barre-retour.css";

const ESPACES = ["/eleve", "/parent", "/candidat", "/admin"];

/** Retour à la page précédente et accueil. Sans `accueil`, sert les pages hors des espaces connectés. */
export default function BarreRetour({ accueil }: { accueil?: string }) {
  const chemin = usePathname();
  const router = useRouter();
  const dansEspace = ESPACES.some((e) => chemin === e || chemin.startsWith(`${e}/`));
  if (!accueil && (chemin === "/" || dansEspace)) return null;
  // Depuis l'accueil d'un espace, « Accueil » mène à celui du site.
  const maison = accueil && chemin !== accueil ? accueil : "/";

  const reculer = () => {
    // Après un paiement, la page précédente est celle du prestataire : ne pas y retourner.
    if (window.history.length <= 1 || chemin.startsWith("/paiement/retour")) return router.push(maison);
    const avant = window.location.href;
    window.history.back();
    // Rien avant cette page : le bouton ne doit jamais rester sans effet.
    window.setTimeout(() => {
      if (window.location.href === avant) router.push(maison);
    }, 700);
  };

  return (
    <nav className={`barre-retour${accueil ? "" : " barre-retour-site"} print:hidden`} aria-label="Retour et accueil">
      <button type="button" onClick={reculer}><ArrowLeft size={17} aria-hidden="true" /> Retour</button>
      <Link href={maison}><House size={17} aria-hidden="true" /> Accueil</Link>
    </nav>
  );
}
