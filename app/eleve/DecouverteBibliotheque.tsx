import Link from "next/link";
import { urlFicheTuteur } from "@/lib/fiche-tuteur-lecture";

export type LeconDecouverte = { id: string; titre: string; matiere: string };

export function InvitationBibliotheque() {
  return (
    <aside className="student-empty-state print:hidden" aria-label="Abonnements">
      <p><strong>Envie de continuer à réviser ?</strong></p>
      <p>Abonne-toi à Standard ou Premium pour accéder aux autres cours, aux fiches détaillées et aux séries d’exercices.</p>
      <p><Link href="/eleve/offres" className="student-button student-button-primary">Voir les abonnements</Link></p>
    </aside>
  );
}

export default function DecouverteBibliotheque({ lecons, indisponible }: {
  lecons: LeconDecouverte[];
  indisponible: boolean;
}) {
  return (
    <section aria-labelledby="bibliotheque-decouverte">
      <h2 id="bibliotheque-decouverte">Découverte gratuite</h2>
      <p>Dans chaque matière, la première leçon Standard est gratuite. Termine son quiz pour ouvrir la deuxième, puis celui de la deuxième pour ouvrir la troisième. À partir de la quatrième leçon, il faut un abonnement.</p>
      {indisponible ? (
        <p role="alert">Les leçons de découverte n’ont pas pu être chargées. Recharge la page pour réessayer.</p>
      ) : lecons.length ? (
        <ul className="grid gap-3 py-4 sm:grid-cols-2 lg:grid-cols-3">
          {lecons.map((lecon) => (
            <li key={lecon.id} className="student-document-card rounded-lg border p-4">
              <p>{lecon.matiere}</p>
              <Link id={`ressource-${lecon.id}`} href={`/eleve/cours?id=${lecon.id}`} className="student-inline-link font-semibold">
                {lecon.titre}
              </Link>
              <p><Link href={urlFicheTuteur(lecon.id)} prefetch={false} className="student-inline-link">
                Lire le cours dans le tuteur
              </Link></p>
            </li>
          ))}
        </ul>
      ) : <p>Aucune leçon de découverte n’est encore disponible pour ta classe.</p>}
      <InvitationBibliotheque />
    </section>
  );
}
