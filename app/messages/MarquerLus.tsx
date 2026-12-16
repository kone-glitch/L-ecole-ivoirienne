"use client";

import { useEffect, useRef } from "react";
import { marquerLus } from "./actions";

/** Les messages affichés deviennent « lus ». Ils gardent leur marque « Nouveau » jusqu'à la prochaine visite. */
export default function MarquerLus({ ids }: { ids: string[] }) {
  const fait = useRef(false);
  useEffect(() => {
    if (fait.current) return;
    fait.current = true;
    void marquerLus(ids).catch(() => {});
  }, [ids]);
  return null;
}
