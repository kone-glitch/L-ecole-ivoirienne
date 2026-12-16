import Link from "next/link";
import { etatAbonnement } from "@/lib/abonnement";
import { aRenouveler, specialDesEleves } from "@/lib/special-suivi";

const NOMS = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" } as const;
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** LEI Spécial a ses propres dates : son rappel est séparé de celui de l'offre générale. */
async function RappelSpecial({ userId }: { userId: string }) {
  const matieres = aRenouveler((await specialDesEleves([userId])).get(userId) ?? []);
  if (!matieres.length) return null;
  return (
    <div className="mb-6 rounded-lg border border-orange-300 bg-orange-50 p-4 text-sm text-orange-800">
      LEI Spécial : {matieres.map((m) => `${m.matiere} ${NOMS[m.niveau]} ${m.actif ? "se termine" : "s’est terminé"} le ${date(m.fin)}`).join(", ")}.
      <Link href="/eleve/special" className="ml-2 font-semibold underline">Voir mes matières</Link>
    </div>
  );
}

export default async function BandeauAbonnement({
  userId,
  role,
}: {
  userId: string;
  role: "parent" | "eleve";
}) {
  const e = await etatAbonnement(userId);
  const special = role === "eleve" ? <RappelSpecial userId={userId} /> : null;
  if ((e.etat !== "bientot" && e.etat !== "expire") || !e.fin) return special;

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
    <>
    {special}
    <div
      className={`mb-6 rounded-lg border p-4 text-sm ${rouge ? "border-red-300 bg-red-50 text-red-800" : "border-orange-300 bg-orange-50 text-orange-800"}`}
    >
      {texte}
      <Link href={parent ? "/parent/offres" : "/eleve/offres"} className="ml-2 font-semibold underline">
        Voir les offres
      </Link>
    </div>
    </>
  );
}
