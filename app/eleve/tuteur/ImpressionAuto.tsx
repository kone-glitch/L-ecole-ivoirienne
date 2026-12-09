"use client";

import { useEffect } from "react";

export default function ImpressionAuto() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 700);
    return () => clearTimeout(t);
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white print:hidden"
    >
      Imprimer / Enregistrer en PDF
    </button>
  );
}
