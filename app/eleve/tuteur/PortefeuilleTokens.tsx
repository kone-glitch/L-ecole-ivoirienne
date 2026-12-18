import { Wallet } from "lucide-react";

type PortefeuilleTokensProps = {
  solde: number | null;
  plafond?: number | null;
  consommes?: number | null;
};

const nombre = new Intl.NumberFormat("fr-CI");

/** Affiche uniquement le solde fourni par le serveur, jamais une estimation du quota. */
export default function PortefeuilleTokens({ solde, plafond, consommes }: PortefeuilleTokensProps) {
  const connu = solde !== null && Number.isSafeInteger(solde) && solde >= 0;
  const maximumConnu = plafond != null && Number.isSafeInteger(plafond) && plafond >= 0;
  return (
    <div className="inline-flex max-w-full items-center gap-2 rounded-xl border border-emerald-800/15 bg-white px-3 py-2 text-sm" aria-label="Portefeuille de tokens">
      <Wallet size={18} className="shrink-0 text-emerald-700" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold text-slate-800">Tokens</p>
        <p className="text-xs text-slate-600" aria-live="polite" aria-atomic="true">
          {connu ? (
            <>
              <strong className="tabular-nums text-emerald-900">{nombre.format(solde ?? 0)}</strong>
              {maximumConnu ? ` / ${nombre.format(plafond ?? 0)}` : ""}
              {" restants"}
            </>
          ) : "Solde indisponible"}
        </p>
        {consommes != null && Number.isSafeInteger(consommes) && consommes >= 0 ? (
          <p className="text-xs text-slate-600"><span className="tabular-nums">{nombre.format(consommes)}</span> utilisés aujourd’hui</p>
        ) : null}
      </div>
    </div>
  );
}
