import { NOMS_NIVEAUX, type Niveau } from "@/lib/special-regles";

export type NiveauChoisi = "gratuit" | Niveau;
const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;

/** Ce que chaque niveau change dans une matière. Les systèmes ouverts sont réglés dans l'administration. */
export function AideNiveaux({ questions = {} }: { questions?: Partial<Record<Niveau, number>> }) {
  const parJour = (n?: number) => (n ? ` ${n} questions par jour à ton tuteur.` : "");
  return (
    <ul className="grid gap-1 text-sm">
      <li><strong>Gratuit :</strong> ton compte gratuit, sans rien payer.</li>
      <li><strong>Standard :</strong> les contenus Standard de la matière.{parJour(questions.standard)}</li>
      <li><strong>Premium :</strong> tous les contenus de la matière, et des explications plus complètes pendant tes cours.{parJour(questions.premium)}</li>
      <li>Au plus 2 matières en Gratuit. Les autres sont en Standard ou Premium.</li>
      <li>Le nombre de questions est pour toute la journée, pas pour chaque matière.</li>
    </ul>
  );
}

/** Gratuit, Standard ou Premium pour une matière, avec le prix de la durée choisie. */
export default function ChoixNiveau({ groupe, matiere, valeur, prix, gratuitFerme = false, onChange }: {
  groupe: string;
  matiere: string;
  valeur: NiveauChoisi;
  /** Sans prix, le niveau n'est pas proposé. */
  prix: Partial<Record<Niveau, number>>;
  /** Déjà deux autres matières en Gratuit. */
  gratuitFerme?: boolean;
  onChange: (n: NiveauChoisi) => void;
}) {
  return (
    <div role="radiogroup" aria-label={`Abonnement pour ${matiere}`} className="grid grid-cols-3 gap-2">
      {(["gratuit", "standard", "premium"] as const).map((n) => {
        const montant = n === "gratuit" ? 0 : prix[n];
        const ferme = montant === undefined || (n === "gratuit" && gratuitFerme);
        return (
          <label key={n} className={`flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border px-1 py-2 text-center text-sm ${valeur === n ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-900"} has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-700 ${ferme ? "pointer-events-none opacity-50" : ""}`}>
            <input type="radio" className="sr-only" name={groupe} checked={valeur === n} disabled={ferme} onChange={() => onChange(n)} />
            <strong>{NOMS_NIVEAUX[n]}</strong>
            <span className="text-xs">{montant === undefined ? "Indisponible" : ferme ? "Déjà 2" : fcfa(montant)}</span>
          </label>
        );
      })}
    </div>
  );
}
