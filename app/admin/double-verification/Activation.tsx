"use client";

import { useActionState } from "react";
import { confirmer, preparer, type EtatActivation } from "./actions";

const CHAMP = "mt-1 w-full max-w-xs rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-normal";

function Erreur({ texte }: { texte?: string }) {
  return texte ? <p className="site-settings-error" role="alert">{texte}</p> : null;
}

function Confirmer({ depart }: { depart: EtatActivation }) {
  const [etat, action, attente] = useActionState(confirmer, depart);
  return (
    <div className="flex flex-col gap-4">
      <p><strong>1.</strong> Installe sur ton téléphone une application de codes gratuite, comme Google Authenticator.</p>
      <p><strong>2.</strong> Dans l’application, appuie sur « + » et scanne cette image.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={depart.image} alt="Image à scanner avec l’application de codes" width={200} height={200} className="rounded-xl bg-white p-2" />
      <div>
        <p>Pas de deuxième appareil pour scanner ? Saisis cette clé dans l’application :</p>
        <code className="mt-1 block break-all rounded-xl bg-slate-100 p-3 text-slate-900">{depart.cle}</code>
        <p className="mt-2"><strong>Écris cette clé sur papier et garde-la chez toi.</strong> Elle permet de retrouver tes codes si tu perds ton téléphone. Ne l’envoie à personne.</p>
      </div>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="facteur" value={depart.facteur} />
        <label className="block font-bold">
          3. Les 6 chiffres affichés dans l’application
          <input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" className={CHAMP} />
        </label>
        <Erreur texte={etat.erreur} />
        <div><button className="btn btn-brand-primary" disabled={attente}>{attente ? "Vérification…" : "Activer"}</button></div>
      </form>
    </div>
  );
}

export default function Activation() {
  const [etat, action, attente] = useActionState(preparer, {} as EtatActivation);
  if (etat.facteur) return <Confirmer depart={etat} />;
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="block font-bold">
        Ton mot de passe actuel
        <input name="mot_de_passe" type="password" required autoComplete="current-password" className={CHAMP} />
      </label>
      <Erreur texte={etat.erreur} />
      <div><button className="btn btn-brand-primary" disabled={attente}>{attente ? "Préparation…" : "Commencer"}</button></div>
    </form>
  );
}
