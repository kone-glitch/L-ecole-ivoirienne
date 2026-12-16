import Link from "next/link";
import { LEGAL_VISIBLE } from "@/lib/legal";

export const PAGES_LEGALES = [
  { href: "/mentions-legales", nom: "Mentions légales" },
  { href: "/conditions", nom: "Conditions et remboursements" },
  { href: "/confidentialite", nom: "Confidentialité" },
];

/** Liens à placer dans un pied de page existant. N'affiche rien tant que les textes ne sont pas publiés. */
export default function LiensLegaux() {
  if (!LEGAL_VISIBLE) return null;
  return <>{PAGES_LEGALES.map((p) => <Link key={p.href} href={p.href}>{p.nom}</Link>)}</>;
}

/** Case obligatoire des formulaires d'inscription. Les liens gardent le formulaire ouvert. */
export function CaseConditions() {
  if (!LEGAL_VISIBLE) return null;
  return (
    <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
      <input name="conditions" type="checkbox" required className="mt-1 h-4 w-4 shrink-0" />
      <span>
        J’accepte les <a href="/conditions" target="_blank" className="font-bold underline">conditions</a> et j’ai lu la{" "}
        <a href="/confidentialite" target="_blank" className="font-bold underline">politique de confidentialité</a>, y compris
        l’envoi de mes questions au service technique du tuteur, hors de Côte d’Ivoire.
      </span>
    </label>
  );
}
