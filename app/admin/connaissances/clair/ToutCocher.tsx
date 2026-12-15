"use client";

export default function ToutCocher({ matiere }: { matiere: string }) {
  return (
    <button
      type="button"
      className="rounded-lg border px-4 py-2 font-semibold"
      onClick={(e) => {
        const cases = [...(e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[name="lecon"]') ?? [])];
        const cocher = cases.some((c) => !c.checked);
        cases.forEach((c) => (c.checked = cocher));
      }}
    >
      Tout cocher ou décocher<span className="sr-only"> en {matiere}</span>
    </button>
  );
}
