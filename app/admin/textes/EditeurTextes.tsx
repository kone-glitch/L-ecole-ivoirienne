"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import type { HomeCopy } from "@/lib/site-config";
import { enregistrerTextesSite } from "./actions";

const CHAMPS: { key: keyof HomeCopy; label: string; hint: string; multiline?: boolean }[] = [
  { key: "heroTitle", label: "Titre principal", hint: "Le premier message lu sur la page d’accueil." },
  { key: "heroSubtitle", label: "Sous-titre", hint: "Explique concrètement ce que la plateforme apporte.", multiline: true },
  { key: "studentCta", label: "Bouton élève", hint: "Action principale de l’accueil." },
  { key: "parentCta", label: "Bouton parent", hint: "Action secondaire de l’accueil." },
  { key: "reassurance", label: "Précision sous les boutons", hint: "Ex. conditions pour commencer." },
  { key: "tutorTitle", label: "Service : tuteur", hint: "Titre de la présentation du tuteur." },
  { key: "tutorText", label: "Description : tuteur", hint: "Explique comment l’élève l’utilise.", multiline: true },
  { key: "coursesTitle", label: "Service : cours", hint: "Titre de la présentation des ressources." },
  { key: "coursesText", label: "Description : cours", hint: "Précise les niveaux et ressources disponibles.", multiline: true },
  { key: "familyTitle", label: "Service : familles", hint: "Titre de la présentation du suivi parent." },
  { key: "familyText", label: "Description : familles", hint: "Explique ce que le parent peut suivre.", multiline: true },
  { key: "plansTitle", label: "Titre des offres", hint: "Titre de la section des abonnements." },
  { key: "plansText", label: "Description des offres", hint: "Informations sur les offres et paiements.", multiline: true },
  { key: "closingTitle", label: "Titre du dernier appel à l’action", hint: "Message avant le bouton final." },
  { key: "closingText", label: "Description du dernier appel à l’action", hint: "Phrase qui accompagne le bouton.", multiline: true },
  { key: "closingCta", label: "Bouton final", hint: "Libellé du bouton de fin de page." },
];

function BoutonEnregistrer() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-brand-primary" type="submit" disabled={pending}>
      {pending ? "Enregistrement…" : "Enregistrer les textes"}
    </button>
  );
}

export default function EditeurTextes({ initial }: { initial: HomeCopy }) {
  const [values, setValues] = useState<HomeCopy>(initial);

  return (
    <form action={enregistrerTextesSite} className="site-copy-form">
      <div className="site-copy-grid">
        {CHAMPS.map((champ) => (
          <label key={champ.key} className="site-copy-field">
            <span>{champ.label}</span>
            {champ.multiline ? (
              <textarea
                name={champ.key}
                value={values[champ.key]}
                maxLength={300}
                rows={3}
                required
                onChange={(event) => setValues({ ...values, [champ.key]: event.target.value })}
              />
            ) : (
              <input
                name={champ.key}
                value={values[champ.key]}
                maxLength={300}
                required
                onChange={(event) => setValues({ ...values, [champ.key]: event.target.value })}
              />
            )}
            <small>{champ.hint} · {values[champ.key].length}/300</small>
          </label>
        ))}
      </div>
      <div className="site-config-actions">
        <button type="button" className="btn btn-verre" onClick={() => setValues(initial)}>
          Annuler les changements
        </button>
        <BoutonEnregistrer />
      </div>
    </form>
  );
}
