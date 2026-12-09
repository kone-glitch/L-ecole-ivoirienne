"use client";

export default function BoutonPdf() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-lg border border-emerald-600 px-4 py-2 font-semibold text-emerald-700 hover:bg-emerald-50"
    >
      Télécharger en PDF
    </button>
  );
}
