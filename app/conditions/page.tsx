import type { Metadata } from "next";
import Link from "next/link";
import PageLegale from "../PageLegale";
import { lienWhatsApp } from "@/lib/contact";

export const metadata: Metadata = { title: "Conditions et remboursements | L’École Ivoirienne" };

export default function Page() {
  return (
    <PageLegale titre="Conditions d’utilisation et de vente" intro="Les règles du service, des abonnements et des remboursements, en mots simples.">
      <h2>1. Le service</h2>
      <p>L’École Ivoirienne aide les élèves à comprendre leurs cours et à préparer leurs examens, avec un tuteur par intelligence artificielle, une bibliothèque et un espace parent. Le contenu de la bibliothèque dépend de la classe et évolue : consulte ce qui est disponible avant de choisir une offre.</p>
      <p>Le vendeur est présenté dans les <Link href="/mentions-legales">mentions légales</Link>.</p>

      <h2>2. Le compte</h2>
      <ul>
        <li>Un élève de moins de 18 ans doit avoir l’accord d’un parent ou d’un responsable pour s’inscrire et pour acheter.</li>
        <li>Les informations données doivent être exactes. Le mot de passe est personnel.</li>
        <li>Un compte utilisé pour tricher, nuire aux autres ou attaquer le service peut être suspendu.</li>
      </ul>

      <h2>3. Le tuteur par intelligence artificielle</h2>
      <p>Le tuteur peut se tromper. Il aide à réviser, mais ne remplace ni un enseignant ni les documents officiels. Nous ne promettons ni note, ni réussite à un examen ou à un concours. Le nombre de questions par jour dépend de l’offre.</p>

      <h2>4. Prix et paiement</h2>
      <ul>
        <li>Les prix sont affichés en francs CFA. Le montant exact à payer est affiché avant la confirmation.</li>
        <li>Pour commander : choisis un forfait, vérifie le récapitulatif (offre, durée, bénéficiaire, montant), puis confirme sur la page de paiement. Tu peux revenir en arrière et corriger ton choix avant de confirmer.</li>
        <li>Le paiement se fait une seule fois pour la durée choisie. <strong>Il n’y a pas de renouvellement ni de prélèvement automatique.</strong></li>
        <li>L’abonnement s’active quand le paiement est confirmé. Son état et sa date de fin apparaissent dans ton espace.</li>
        <li>Si la même offre est déjà active, la nouvelle période commence à la fin de la précédente.</li>
        <li>À la fin de la période, le compte revient à l’offre gratuite. Il n’est pas supprimé.</li>
      </ul>

      <h2>5. Remboursements</h2>
      <p>Nous remboursons le montant payé quand :</p>
      <ul>
        <li>le même achat a été débité deux fois par erreur ;</li>
        <li>le paiement a été débité, mais l’abonnement n’a pas pu être activé ;</li>
        <li>une panne de notre côté a empêché d’utiliser le service payé pendant toute sa durée.</li>
      </ul>
      <p>Cette liste ne retire aucun droit prévu par la loi ivoirienne, notamment par la loi n° 2016-412 du 15 juin 2016 relative à la consommation.</p>
      <p>Pour demander un remboursement, écris-nous <a href={lienWhatsApp("Bonjour, je souhaite demander un remboursement sur L’École Ivoirienne.")} target="_blank" rel="noopener noreferrer">sur WhatsApp</a> avec la date, le montant et le numéro utilisé pour payer. N’envoie jamais ton code secret Mobile Money : nous ne le demandons jamais.</p>

      <h2>6. Parrainage</h2>
      <p>Les récompenses et leurs conditions sont affichées dans l’espace parrainage. Une récompense obtenue par fraude, ou liée à un achat remboursé, peut être annulée.</p>

      <h2>7. Interruptions et changements</h2>
      <p>Le service peut être interrompu pour un entretien ou une panne. Si ces conditions changent, la nouvelle version est publiée ici. Un changement de prix ne modifie pas une période déjà payée.</p>

      <h2>8. Désaccord</h2>
      <p>Écris-nous d’abord pour chercher une solution. Ces conditions suivent le droit ivoirien. Si aucun accord n’est trouvé, le tribunal compétent est celui prévu par la loi.</p>

      <p>Tu peux enregistrer ou imprimer cette page pour en garder une copie. Les données personnelles sont expliquées dans la <Link href="/confidentialite">politique de confidentialité</Link>.</p>
    </PageLegale>
  );
}
