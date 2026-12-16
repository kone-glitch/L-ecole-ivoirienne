"use client";

import { useEffect } from "react";

/** Amène l'élève au début de la dernière réponse, au lieu du haut de la conversation. */
export default function AllerReponse({ id }: { id: string }) {
  useEffect(() => {
    const image = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(image);
  }, [id]);
  return null;
}
