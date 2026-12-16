"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Recharge la page à l'heure du prochain cours. Le délai vient du serveur : l'heure du téléphone ne compte pas. */
export default function Actualiser({ dans }: { dans: number }) {
  const router = useRouter();
  useEffect(() => {
    const depart = Date.now();
    const minuterie = setTimeout(() => router.refresh(), dans + 1000);
    // Un téléphone en veille arrête la minuterie.
    const retour = () => {
      if (document.visibilityState === "visible" && Date.now() - depart > dans) router.refresh();
    };
    document.addEventListener("visibilitychange", retour);
    return () => {
      clearTimeout(minuterie);
      document.removeEventListener("visibilitychange", retour);
    };
  }, [dans, router]);
  return null;
}
