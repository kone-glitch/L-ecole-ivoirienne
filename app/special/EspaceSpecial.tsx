import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { etatAbonnement } from "@/lib/abonnement";
import { matieresDeClasse } from "@/lib/matieres-classe";
import { NOMS_OFFRES } from "@/lib/abonnements-affichage";
import { parcoursDe } from "@/lib/concours";
import { nomPrepa } from "@/lib/concours/regles";
import { soldeDuParrain } from "@/lib/parrainage";
import { modeSasPay, saspayEstConfigure } from "@/lib/saspay";
import { NOMS_NIVEAUX, type Ligne, type LigneCatalogue, type Niveau } from "@/lib/special-regles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import Composer from "./Composer";
import "../concours/concours.css";

type Droit = {
  id: number; parcours: string; concours: string | null; matiere: string; formule: string; seances: number; minutes: number;
  questions_jour: number; debut: string; fin: string; etat: "actif" | "a_venir" | "expire" | "annule"; agent: string; agent_role: string; agent_couleur: string; niveau: Niveau;
};
const ETATS = { actif: "Actif", a_venir: "Démarre ensuite", expire: "Expiré", annule: "Annulé" };
const jour = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function EspaceSpecial({ espace, ok, demandes }: { espace: "eleve" | "candidat"; ok?: string; demandes?: Ligne[] }) {
  const base = espace === "eleve" ? "/eleve" : "/candidat";
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) redirect("/connexion");
  const admin = createAdminClient();
  const [{ data: moi }, { data: config, error }, { data: lus, error: erreurDroits }, general, { solde }] = await Promise.all([
    admin.from("profiles").select("full_name, role, level_id").eq("id", user.id).single(),
    admin.from("special_config").select("vente_ouverte, abonnement_general_requis, bibliotheque, quiz_examens, cours_du_jour, telechargements").eq("singleton", true).maybeSingle(),
    admin.rpc("special_droits", { p_user: user.id }),
    etatAbonnement(user.id),
    soldeDuParrain(user.id),
  ]);
  if (espace === "eleve" && moi?.role !== "student") redirect("/parent");
  const droits = (lus ?? []) as Droit[];
  // Matières cochées à l'inscription : déjà cochées ici, tant que l'élève n'a rien acheté.
  const { data: choix } = espace === "eleve" && !droits.length
    ? await admin.from("inscription_choix").select("matieres").eq("student_id", user.id).maybeSingle()
    : { data: null };
  const matieres = espace === "eleve" ? await matieresDeClasse(moi?.level_id ?? 0) : [];
  const idsMatieres = new Set(matieres.map((m) => m.id));
  const choisies = matieres.filter((m) => choix?.matieres.includes(m.id));
  const prenom = (moi?.full_name ?? "").split(" ")[0];

  // Chaque espace ne propose que son parcours : classe de l'élève, ou concours du candidat.
  const sources = espace === "eleve"
    ? [{ cle: "classe", titre: "Mes matières de classe", parcours: "scolaire" as const, concoursId: null }]
    : (await parcoursDe(user.id)).map((p) => ({ cle: p.concours.slug, titre: nomPrepa(p.concours), parcours: "concours" as const, concoursId: p.concours.id }));
  const compositions = config?.vente_ouverte
    ? await Promise.all(sources.map(async (s) => ({
        ...s,
        catalogue: (((await admin.rpc("special_catalogue", { p_user: user.id, p_parcours: s.parcours, p_concours: s.concoursId })).data ?? []) as LigneCatalogue[])
          .filter((l) => s.parcours !== "scolaire" || idsMatieres.has(l.subject_id)),
      })))
    : [];
  // Seulement ce que l'administration a vraiment ouvert au Spécial.
  const compris = [
    config?.bibliotheque && "les cours et fiches de la bibliothèque",
    config?.quiz_examens && "les quiz et examens blancs",
    config?.cours_du_jour && "l’emploi du temps et le cours du jour",
    config?.telechargements && "les téléchargements",
  ].filter(Boolean);
  const manqueGeneral = Boolean(config?.abonnement_general_requis) && general.offre === "gratuit";

  return (
    <main className="concours concours-public">
      <div>
        <h1>Mes abonnements</h1>
        <p className="concours-aide">Ton abonnement général et tes matières renforcées ont chacun leurs droits et leur date de fin.</p>
      </div>
      {ok && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-800">Ton abonnement spécial est activé.</p>}
      {(error || erreurDroits) && <p role="alert" className="concours-avis">Tes abonnements par matière sont momentanément indisponibles. Réessaie dans un instant.</p>}

      <div className="concours-grille">
        <section className="concours-carte">
          <h2>Mon abonnement général</h2>
          <p><strong>{NOMS_OFFRES[general.offre]}</strong>{general.fin && general.offre !== "gratuit" ? `, jusqu’au ${jour(general.fin)}` : ""}</p>
          {espace === "eleve" ? <Link href="/eleve/offres" className="underline">Voir les offres</Link>
            : <p className="concours-aide">Les abonnements généraux pour les concours ne sont pas encore en vente.</p>}
        </section>
        <section className="concours-carte">
          <h2>Mes récompenses</h2>
          <p><strong>{new Intl.NumberFormat("fr-FR").format(Math.max(0, solde))} FCFA</strong> disponibles</p>
          <Link href={`${base}/parrainage`} className="underline">Voir mes gains et inviter</Link>
        </section>
      </div>

      {droits.length > 0 && (
        <section className="grid gap-3">
          <h2>Mes abonnements spéciaux</h2>
          <div className="concours-grille">
            {droits.map((d) => (
              <article key={d.id} className="concours-carte concours-tuteur" style={{ "--tuteur": d.agent_couleur } as CSSProperties}>
                <h3 className="font-bold">{d.matiere} · {NOMS_NIVEAUX[d.niveau]}</h3>
                <span className={`concours-statut ${d.etat === "actif" ? "is-ouvert" : ""}`}>{ETATS[d.etat]}</span>
                {d.concours && <p className="concours-aide">{d.concours}</p>}
                <p>Du {jour(d.debut)} au {jour(d.fin)}</p>
                <p className="concours-aide">{d.formule} : {d.seances} séance{d.seances > 1 ? "s" : ""} de {d.minutes} minutes, {d.questions_jour} questions par jour au tuteur.</p>
                {d.etat === "actif" && <p>Bonjour{prenom ? ` ${prenom}` : ""}, je suis {d.agent}, l’intelligence artificielle qui t’accompagne en {d.matiere}, avec ton tuteur principal.</p>}
                {(d.etat === "expire" || d.etat === "annule") && <p className="concours-aide">Tes résultats et ta progression sont conservés.</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="grid gap-4">
        <h2>Composer mon abonnement spécial</h2>
        {espace === "eleve" && compris.length ? <p>Ouvert dans chaque matière Standard ou Premium : <strong>{compris.join(", ")}</strong>.</p> : null}
        {choisies?.length ? <p>Matières choisies à l’inscription : <strong>{choisies.map((m) => m.name).join(", ")}</strong>.</p> : null}
        {!config?.vente_ouverte ? (
          <p className="concours-aide">Les abonnements Standard et Premium par matière ne sont pas encore ouverts. Ton compte gratuit fonctionne déjà.</p>
        ) : manqueGeneral ? (
          <p className="concours-avis">Un abonnement général actif est nécessaire avant de renforcer une matière.</p>
        ) : compositions.length === 0 ? (
          <p className="concours-aide">Choisis d’abord ton concours. <Link href="/candidat" className="underline">Mon concours</Link></p>
        ) : compositions.map((c) => (
          <div key={c.cle} className="grid gap-3">
            <h3 className="font-bold">{c.titre}</h3>
            {c.catalogue.length === 0 ? <p className="concours-aide">Aucune matière n’est encore disponible pour ce parcours.</p>
              : <Composer initiales={c.parcours === "scolaire" ? choisies.map((m) => m.id) : []} demandes={c.parcours === "scolaire" ? demandes : undefined} parcours={c.parcours} concoursId={c.concoursId} catalogue={c.catalogue} solde={solde} paiementOuvert={Boolean(modeSasPay()) && saspayEstConfigure()} />}
          </div>
        ))}
      </section>
    </main>
  );
}
