import type { Metadata } from "next";
import Link from "next/link";
import PageLegale from "../PageLegale";
import { EDITEUR } from "@/lib/legal";
import { lienWhatsApp } from "@/lib/contact";

export const metadata: Metadata = { title: "Confidentialité | L’École Ivoirienne" };

export default function Page() {
  return (
    <PageLegale titre="Politique de confidentialité" intro="Quelles informations nous utilisons, pourquoi, et comment garder le contrôle.">
      <h2>1. Qui est responsable</h2>
      <p>{EDITEUR.nom}, éditeur de L’École Ivoirienne, présenté dans les <Link href="/mentions-legales">mentions légales</Link>.</p>

      <h2>2. Les informations utilisées</h2>
      <ul>
        <li><strong>Compte :</strong> nom, numéro de téléphone, identifiant ou email, classe ou concours préparé, lien entre le parent et l’enfant. Le mot de passe est enregistré sous une forme illisible.</li>
        <li><strong>Tuteur :</strong> les questions posées et les réponses reçues.</li>
        <li><strong>Paiements :</strong> offre, montant, date, état et référence. Nous ne recevons jamais le code secret Mobile Money.</li>
        <li><strong>Parrainage :</strong> invitations, récompenses et, si tu demandes un versement, le nom et le numéro qui doivent le recevoir.</li>
        <li><strong>Avis :</strong> la note, le message et, si tu les donnes, ton nom et ton email.</li>
        <li><strong>Visites :</strong> la page ouverte, la provenance et le type d’appareil, avec une empreinte technique qui change chaque jour.</li>
      </ul>

      <h2>3. Pourquoi</h2>
      <p>Pour créer et protéger le compte, répondre aux questions, permettre au parent de suivre l’élève, gérer les paiements et le parrainage, répondre à tes demandes et améliorer le service. Nous ne vendons pas ces informations.</p>

      <h2>4. Qui peut les voir</h2>
      <ul>
        <li>Le parent lié au compte peut voir l’activité de l’élève : le nombre de messages au tuteur et le titre de ses conversations.</li>
        <li>Les personnes autorisées de notre équipe y accèdent pour aider, assurer la sécurité et contrôler la qualité. Elles peuvent lire les conversations.</li>
        <li>Nos prestataires techniques interviennent pour l’hébergement, la base de données, le tuteur, les messages et le paiement, chacun pour sa mission.</li>
        <li>Les autorités, lorsque la loi l’exige.</li>
      </ul>

      <h2>5. Le tuteur et l’envoi hors de Côte d’Ivoire</h2>
      <p>Pour répondre, le tuteur transmet à un prestataire spécialisé la question, la classe et les derniers messages de la conversation. Nous n’ajoutons ni le nom, ni le téléphone, ni l’identifiant de l’élève. N’écris donc pas d’informations personnelles dans tes questions.</p>
      <p>Certains prestataires conservent ou traitent des données hors de Côte d’Ivoire.</p>

      <h2>6. Les élèves mineurs</h2>
      <p>Un élève de moins de 18 ans s’inscrit avec l’accord d’un parent ou d’un responsable. Celui-ci peut nous demander de consulter, corriger ou supprimer les informations de l’enfant.</p>

      <h2>7. Combien de temps</h2>
      <ul>
        <li><strong>Compte :</strong> jusqu’à sa suppression, que tu peux demander à tout moment.</li>
        <li><strong>Conversations :</strong> l’élève peut les supprimer depuis son historique, où la durée de conservation en vigueur est indiquée.</li>
        <li><strong>Visites :</strong> environ 400 jours.</li>
        <li><strong>Paiements :</strong> pendant la durée imposée par les règles comptables et fiscales.</li>
      </ul>

      <h2>8. Ce qui est gardé sur ton appareil</h2>
      <p>Un témoin de connexion garde ta session ouverte. Si tu viens par une invitation, son code est gardé 30 jours. Tes préférences de couleur peuvent aussi être gardées. Nous n’utilisons pas de témoin publicitaire.</p>

      <h2>9. Tes droits</h2>
      <p>Tu peux demander à consulter tes informations, à en recevoir une copie, à les corriger, à les supprimer ou à refuser leur utilisation pour un motif légitime. Tu peux aussi refuser de nous les donner : certaines sont toutefois nécessaires pour créer un compte.</p>
      <p>Écris-nous <a href={lienWhatsApp("Bonjour, j’ai une demande sur mes données personnelles.")} target="_blank" rel="noopener noreferrer">sur WhatsApp</a>{EDITEUR.email ? <> ou à {EDITEUR.email}</> : null}. Nous pouvons vérifier que le compte t’appartient avant d’agir.</p>
      <p>En Côte d’Ivoire, la loi n° 2013-450 du 19 juin 2013 protège les données personnelles. Tu peux aussi saisir l’autorité de protection, l’ARTCI.</p>
    </PageLegale>
  );
}
