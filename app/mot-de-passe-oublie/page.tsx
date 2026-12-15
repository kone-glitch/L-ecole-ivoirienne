import Link from "next/link";
import PageAuth from "../PageAuth";
import { demanderCodeSms, demanderReinitialisation, verifierCodeSms } from "./actions";
import { masquerTelephone, numeroRetenu, smsActif } from "@/lib/sms";
import { lireIdForfait } from "@/lib/abonnements-affichage";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; etat?: string; plan?: string; mode?: string }>;
}) {
  const { erreur, etat, plan, mode } = await searchParams;
  const planId = lireIdForfait(plan);
  const queryPlan = planId ? `?plan=${planId}` : "";
  const sms = smsActif();
  const parSms = sms && mode === "sms";
  const enAttente = parSms && etat === "code" ? await numeroRetenu() : null;
  const lienMode = (m: "sms" | "email") =>
    `/mot-de-passe-oublie?mode=${m}${planId ? `&plan=${planId}` : ""}`;

  return (
    <PageAuth
      titre="Mot de passe oublié ?"
      intro={
        sms
          ? "Reçois un code par SMS sur ton numéro vérifié, ou un lien par email, pour choisir un nouveau mot de passe."
          : "Entre l’adresse email associée à ton compte parent ou élève. Si elle correspond à un compte autorisé, nous t’enverrons un lien pour choisir un nouveau mot de passe."
      }
      pied={
        <>
          <Link href={`/connexion${queryPlan}`} className="font-bold text-vert-ci underline">
            Retour à la connexion
          </Link>
        </>
      }
    >
      <h2 className="font-display text-xl font-bold leading-tight">Réinitialiser le mot de passe</h2>

      {sms ? (
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-bold" role="tablist" aria-label="Moyen de récupération">
          <Link role="tab" aria-selected={parSms} href={lienMode("sms")} className={`rounded-lg px-3 py-2 text-center ${parSms ? "bg-white shadow-sm" : "text-slate-600"}`}>Par SMS</Link>
          <Link role="tab" aria-selected={!parSms} href={lienMode("email")} className={`rounded-lg px-3 py-2 text-center ${!parSms ? "bg-white shadow-sm" : "text-slate-600"}`}>Par email</Link>
        </div>
      ) : null}

      {parSms && erreur === "numero" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Écris un numéro ivoirien à 10 chiffres, par exemple 07 00 00 00 00.
        </p>
      ) : null}
      {parSms && erreur === "code" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Ce code est incorrect ou a expiré. Vérifie-le ou demande un nouveau code.
        </p>
      ) : null}

      {erreur === "email" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Entre une adresse email valide.
        </p>
      ) : null}
      {erreur === "lien" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Ce lien n’est plus valide. Demande-en un nouveau ci-dessous.
        </p>
      ) : null}
      {etat === "envoye" ? (
        <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
          Si cette adresse correspond à un compte autorisé, un lien vient d’être envoyé. Vérifie aussi tes courriers indésirables.
        </p>
      ) : null}

      {parSms ? (
        enAttente ? (
          <>
            <p className="mt-4 text-sm text-slate-700">
              Si le {masquerTelephone(enAttente)} est un numéro vérifié, un code à 6 chiffres vient d’être envoyé par SMS.
            </p>
            <form action={verifierCodeSms} className="mt-4 flex flex-col gap-4">
              {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
              <label className="block text-sm font-bold">
                Code reçu
                <input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} placeholder="123456" className={`${CHAMP} text-center text-2xl tracking-[0.4em]`} />
              </label>
              <button type="submit" className="btn btn-primaire w-full">Continuer</button>
            </form>
            <form action={demanderCodeSms} className="mt-3">
              {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
              <input type="hidden" name="phone" value={enAttente} />
              <button type="submit" className="text-sm font-bold text-vert-ci underline">Renvoyer un code</button>
            </form>
          </>
        ) : (
          <form action={demanderCodeSms} className="mt-4 flex flex-col gap-4">
            {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
            <label className="block text-sm font-bold">
              Numéro de téléphone vérifié
              <input name="phone" type="tel" required inputMode="tel" autoComplete="tel" placeholder="07 00 00 00 00" className={CHAMP} />
            </label>
            <button type="submit" className="btn btn-primaire w-full">Recevoir un code</button>
          </form>
        )
      ) : (
      <>
      <form action={demanderReinitialisation} className="mt-4 flex flex-col gap-4">
        {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
        <label className="block text-sm font-bold">
          Email associé au compte
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            className={CHAMP}
          />
        </label>
        <button type="submit" className="btn btn-primaire w-full">Envoyer le lien</button>
      </form>

      <aside className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
        Élève sans email de récupération ? {sms ? "Utilise la récupération par SMS, ou ajoute un email dans Paramètres." : "Si tu es connecté, ajoute-en un dans Paramètres avant d’en avoir besoin."} Si ton compte est lié à un parent, celui-ci peut aussi définir un nouveau mot de passe depuis son espace parent.
      </aside>
      </>
      )}
    </PageAuth>
  );
}
