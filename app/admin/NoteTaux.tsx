import { enFcfa, type Taux } from "@/lib/dollars";

export default function NoteTaux({ taux }: { taux: Taux | null }) {
  return (
    <p className="tdb-carte-aide">
      {taux
        ? `Montants en dollars, visibles par toi seul. Taux officiel du ${taux.jour.split("-").reverse().join("/")} : 1 $ = ${enFcfa(Math.round(taux.fcfa))}. Les clients voient et paient en FCFA.`
        : "Le taux du dollar ne répond pas : les montants s’affichent en FCFA pour le moment."}
    </p>
  );
}
