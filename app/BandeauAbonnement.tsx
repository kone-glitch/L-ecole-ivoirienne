import Link from "next/link";
import { etatAbonnement } from "@/lib/abonnement";

const NOMS = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" } as const;
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export default async function BandeauAbonnement({
  userId,
  role,
}: {
  userId: string;
  role: "parent" | "eleve";
}) {
  const e = await etatAbonnement(userId);
  if ((e.etat !== "bientot" && e.etat !== "expire") || !e.fin) return null;

  const parent = role === "parent";
  const jours = e.joursRestants ?? 0;
  const sujet = parent ? "Votre abonnement" : "Ton abonnement";
  let texte: string;
  if (e.etat === "expire") {
    texte = `${sujet} a expiré le ${date(e.fin)}. ${parent ? "Votre compte est revenu" : "Ton compte est revenu"} à l'offre Gratuite, avec des limites réduites.`;
  } else {
    const delai = jours <= 1 ? "dans moins de 24 heures" : `dans ${jours} jours`;
    texte = `${sujet} ${NOMS[e.offre]} expire ${delai} (le ${date(e.fin)}). ${parent ? "Renouvelez-le pour garder vos avantages." : "Renouvelle-le pour garder tes avantages."}`;
  }
  const rouge = e.etat === "expire";
  return (
    <div
      className={`mb-6 rounded-lg border p-4 text-sm ${rouge ? "border-red-300 bg-red-50 text-red-800" : "border-orange-300 bg-orange-50 text-orange-800"}`}
    >
      {texte}
      <Link href={parent ? "/parent/offres" : "/eleve/offres"} className="ml-2 font-semibold underline">
        Voir les offres
      </Link>
    </div>
  );
}
