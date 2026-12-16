import type { Metadata } from "next";
import PageLegale from "../PageLegale";
import { EDITEUR, type Editeur } from "@/lib/legal";
import { lienWhatsApp } from "@/lib/contact";

export const metadata: Metadata = { title: "Mentions légales | L’École Ivoirienne" };

const LIGNES: [keyof Editeur, string][] = [
  ["nom", "Éditeur du site"],
  ["raisonSociale", "Raison sociale"],
  ["formeJuridique", "Forme juridique"],
  ["capital", "Capital social"],
  ["rccm", "Registre du commerce (RCCM)"],
  ["numeroFiscal", "Numéro fiscal"],
  ["siege", "Adresse du siège"],
  ["responsable", "Responsable de la publication"],
  ["email", "Email"],
  ["telephone", "Téléphone"],
  ["hebergeur", "Hébergeur du site"],
  ["autorisationDonnees", "Autorisation de traitement des données"],
];

export default function Page() {
  return (
    <PageLegale titre="Mentions légales" intro="Qui édite L’École Ivoirienne et comment nous joindre.">
      <dl>
        {LIGNES.map(([champ, nom]) => (
          <div key={champ}>
            <dt>{nom}</dt>
            <dd className={EDITEUR[champ] ? undefined : "legal-manque"}>{EDITEUR[champ] ?? "À compléter"}</dd>
          </div>
        ))}
      </dl>
      <h2>Nous écrire</h2>
      <p>Pour une question ou une réclamation, écris-nous par email ou <a href={lienWhatsApp()} target="_blank" rel="noopener noreferrer">sur WhatsApp</a>.</p>
      <h2>Contenus du site</h2>
      <p>Les textes, cours, images et marques de L’École Ivoirienne sont protégés. Tu peux les utiliser pour tes études. Les revendre ou les publier ailleurs demande notre accord écrit.</p>
      <h2>Concours et examens</h2>
      <p>L’École Ivoirienne est un service privé de soutien scolaire. Elle n’organise aucun examen ni concours. Les inscriptions et les résultats officiels relèvent des organisateurs.</p>
    </PageLegale>
  );
}
