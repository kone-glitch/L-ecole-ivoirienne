import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { choixLangue, semaineClasse } from "@/lib/emploi-classe";
import { coursDuJour, lireEmploi } from "@/lib/emploi-eleve";
import { dateDuJour, etatCours, heureLisible } from "@/lib/emploi-du-temps";
import BoutonCours from "../tuteur/BoutonCours";
import CarteCours from "./CarteCours";
import SemaineClasse from "./SemaineClasse";
import { suivreClasse } from "./actions";

/**
 * « Mon emploi du temps » : celui de la classe, à enregistrer en un clic. Rien si la classe n'en a pas.
 * `depuis` : la page où l'élève revient. Chez le tuteur, la carte est repliée et montre aussi les cours du jour.
 */
export default async function EmploiClasse({ eleveId, depuis }: { eleveId: string; depuis: "tuteur" | "emploi" }) {
  const e = await lireEmploi(eleveId);
  if (!e?.classe) return null;
  const { places, dates, debut } = e.classe;
  const suivies = e.matieres.map((m) => m.subject_id);
  const inscrit = Boolean(e.emploi) && !e.change;
  const aSuivre = new Set(e.creneaux.map((c) => c.subject_id));
  const visibles = places.filter((p) => (inscrit ? aSuivre.has(p.subject_id) : !suivies.length || suivies.includes(p.subject_id)));
  const langues = choixLangue(places, suivies);
  const semaine = semaineClasse(visibles, dates, debut, e.maintenant);
  const commence = debut && debut > dateDuJour(e.maintenant)
    ? `Les cours commencent le ${new Date(`${debut}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}.`
    : debut ? "" : "La date du premier cours sera bientôt annoncée.";
  const choix = langues.length > 1 ? (
    <label className="emploi-heure">
      <span>Ta langue</span>
      <select name="langue" required defaultValue={langues.find((l) => aSuivre.has(l.id))?.id ?? ""}>
        <option value="" disabled>Choisis</option>
        {langues.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}
      </select>
    </label>
  ) : null;
  const formulaire = (texte: string) => (
    <form action={suivreClasse} className="emploi-suivre">
      <input type="hidden" name="depuis" value={depuis} />
      {choix}
      <BoutonCours attente="Enregistrement…">{texte}</BoutonCours>
    </form>
  );
  const corps = (
    <>
      {commence ? <p className="emploi-aide">{commence}</p> : null}
      <SemaineClasse semaine={semaine} maintenant={e.maintenant} />
      <p className="emploi-aide">Chaque leçon s’ouvre seule, au jour et à l’heure indiqués. Après, elle reste dans ta bibliothèque. Les autres jours, ton tuteur et ta bibliothèque restent ouverts.</p>
      {!suivies.length ? (
        <div className="emploi-suivre">
          <p><strong>Abonne-toi pour l’enregistrer et recevoir les cours de ton tuteur.</strong></p>
          <Link href="/eleve/offres" className="student-button student-button-primary">Voir les abonnements</Link>
        </div>
      ) : !inscrit ? formulaire(e.emploi ? "Mettre à jour mon emploi du temps" : "Enregistrer mon emploi du temps") : (
        choix ? <details className="emploi-changer"><summary>Changer de langue</summary>{formulaire("Enregistrer")}</details> : null
      )}
    </>
  );
  if (depuis === "emploi") return corps;

  const aujourdhui = inscrit ? coursDuJour(e).filter((s) => s.etat !== "faite") : [];
  const prochain = aujourdhui[0];
  return (
    <section className="cours-carte" aria-label="Mon emploi du temps">
      {aujourdhui.length ? (
        <ul className="emploi-liste emploi-du-jour">
          {aujourdhui.map((s) => <CarteCours key={s.id} cours={s} maintenant={e.maintenant} officiel />)}
        </ul>
      ) : null}
      <details className="emploi-volet" open={Boolean(e.emploi) && e.change}>
        <summary>
          <CalendarClock size={19} aria-hidden="true" />
          <span>
            <strong>Mon emploi du temps</strong>
            <small>
              {prochain
                ? etatCours(prochain, e.maintenant) === "verrouille" ? `Prochain cours aujourd’hui à ${heureLisible(prochain.heure)}` : "Un cours t’attend"
                : inscrit ? "Enregistré. Voir ma semaine" : "Appuie pour l’afficher"}
            </small>
          </span>
        </summary>
        {corps}
        {inscrit ? <Link href="/eleve/emploi-du-temps" className="emploi-lien">Voir mes cours et mes retards</Link> : null}
      </details>
    </section>
  );
}
