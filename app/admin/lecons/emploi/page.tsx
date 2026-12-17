import Link from "next/link";
import { ArrowLeft, CalendarClock } from "lucide-react";
import BoutonConfirme from "../../../BoutonConfirme";
import SemaineClasse from "../../../eleve/emploi-du-temps/SemaineClasse";
import { requireAdminPermission } from "@/lib/admin-access";
import { semaineClasse } from "@/lib/emploi-classe";
import { lireEmploiClasse } from "@/lib/emploi-eleve";
import { JOURS } from "@/lib/emploi-du-temps";
import { dateHeure } from "@/lib/publication-lecons";
import { createAdminClient } from "@/lib/supabase/admin";
import { daterLecons, enregistrerEmploi } from "./actions";
import "../lecons.css";

export const dynamic = "force-dynamic";

const LIGNES_LIBRES = 3;

export default async function Page({ searchParams }: { searchParams: Promise<{ classe?: string; erreur?: string; ok?: string }> }) {
  await requireAdminPermission("content:manage");
  const params = await searchParams;
  const admin = createAdminClient();
  const [{ data: niveaux, error: erreurNiveaux }, { data: grilles, error: erreurGrilles }] = await Promise.all([
    admin.from("levels").select("id, name").eq("is_open", true).order("position").order("name"),
    admin.from("emploi_classes").select("level_id").limit(1000),
  ]);
  const classe = niveaux?.find((n) => String(n.id) === params.classe);
  const [emploi, matieres, lecons] = classe
    ? await Promise.all([
        lireEmploiClasse(classe.id).catch(() => undefined),
        admin.from("level_subjects").select("subject_id, subjects(name)").eq("level_id", classe.id),
        admin.from("resources").select("subject_id, lecon_no, published, publier_le").eq("level_id", classe.id).not("lecon_no", "is", null).limit(1000),
      ])
    : [null, null, null];
  const choix = (matieres?.data ?? [])
    .map((m) => ({ id: m.subject_id as number, nom: ([m.subjects].flat()[0] as { name?: string } | undefined)?.name ?? "Matière" }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const maintenant = new Date();
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  const places = emploi?.places ?? [];
  const lignes: { jour: number; heure: string; matiere: number | "" }[] = [
    ...places.map((p) => ({ jour: p.jour, heure: p.heure.slice(0, 5), matiere: p.subject_id })),
    ...Array.from({ length: LIGNES_LIBRES }, () => ({ jour: 1, heure: "18:00", matiere: "" as const })),
  ];
  // Jusqu'où vont les leçons écrites de chaque matière : c'est ce qui dit quoi écrire ensuite.
  const reserve = choix.filter((m) => places.some((p) => p.subject_id === m.id)).map((m) => {
    const siennes = (lecons?.data ?? []).filter((l) => l.subject_id === m.id);
    const ouvertes = new Set(siennes.filter((l) => l.published).map((l) => l.lecon_no));
    const fermees = new Set(siennes.filter((l) => !ouvertes.has(l.lecon_no)).map((l) => l.lecon_no));
    const derniere = siennes.map((l) => l.publier_le as string | null).filter((d): d is string => Boolean(d)).sort().at(-1);
    return { ...m, fermees: fermees.size, derniere };
  });
  const enErreur = erreurNiveaux || erreurGrilles || emploi === undefined || matieres?.error || lecons?.error;

  return (
    <main className="tdb">
      <header className="tdb-entete">
        <div>
          <h2>{classe ? `Emploi du temps · ${classe.name}` : "Emplois du temps des classes"}</h2>
          <p>{classe ? "Les élèves et le tuteur suivent cet emploi du temps. Les heures sont celles d’Abidjan." : "Choisis une classe."}</p>
        </div>
      </header>
      <Link href={classe ? "/admin/lecons/emploi" : "/admin/lecons"} className="lecons-retour">
        <ArrowLeft size={16} aria-hidden="true" /> {classe ? "Toutes les classes" : "Leçons"}
      </Link>
      {params.erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{params.erreur}</p>}
      {params.ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{params.ok}</p>}
      {enErreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">L’emploi du temps n’a pas pu être lu. Recharge la page.</p>}

      {!classe && (
        <ul className="lecons-grille">
          {(niveaux ?? []).map((n) => (
            <li key={n.id}>
              <Link href={`/admin/lecons/emploi?classe=${n.id}`} className="lecons-choix">
                <strong>{n.name}</strong>
                <span className="lecons-compte">
                  {(grilles ?? []).some((g) => g.level_id === n.id) ? "Emploi du temps prêt" : "Pas encore d’emploi du temps"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {classe && !enErreur && (
        <>
          {places.length > 0 && (
            <>
              <section className="tdb-panneau">
                <h3>{emploi?.debut && emploi.debut > aujourdhui ? "Première semaine" : "Les sept prochains jours"}</h3>
                <SemaineClasse semaine={semaineClasse(places, emploi?.dates ?? [], emploi?.debut ?? null, maintenant)} maintenant={maintenant} />
              </section>
              <section className="tdb-panneau">
                <h3>Ouverture automatique des leçons</h3>
                <p className="lecons-compte">
                  Chaque leçon est donnée à une séance de sa matière, dans l’ordre, et s’ouvre à cette heure. Une leçon déjà ouverte le reste. Les dates déjà choisies pour ces matières sont
                  remplacées. Pour une pause, choisis la date de reprise.
                </p>
                <ul className="emploi-reserve">
                  {reserve.map((r) => (
                    <li key={r.id}>
                      <strong>{r.nom}</strong> :{" "}
                      {r.derniere
                        ? `dernière leçon prévue ${dateHeure(r.derniere)}`
                        : r.fermees ? `${r.fermees} leçon${r.fermees > 1 ? "s" : ""} sans date` : "aucune leçon verrouillée"}
                    </li>
                  ))}
                </ul>
                <form action={daterLecons} className="lecons-formulaire">
                  <input type="hidden" name="classe" value={classe.id} />
                  <label>
                    Premier jour de cours
                    <input type="date" name="debut" min={aujourdhui} defaultValue={emploi?.debut && emploi.debut > aujourdhui ? emploi.debut : aujourdhui} required />
                  </label>
                  <BoutonConfirme message="Dater toutes les leçons de cette classe ?" className="lecons-bouton">
                    <CalendarClock size={16} aria-hidden="true" /> Dater les leçons
                  </BoutonConfirme>
                </form>
              </section>
            </>
          )}

          <section className="tdb-panneau">
            <h3>{places.length ? "Changer les jours et les heures" : "Créer l’emploi du temps"}</h3>
            <p className="lecons-compte">Pour retirer un cours, choisis « Aucune ». Deux langues à la même heure : l’élève choisit la sienne.</p>
            <form action={enregistrerEmploi}>
              <input type="hidden" name="classe" value={classe.id} />
              {lignes.map((l, i) => (
                <fieldset key={i} className="lecons-formulaire emploi-ligne">
                  <legend className="sr-only">Cours {i + 1}</legend>
                  <label>
                    Jour
                    <select name="jour" defaultValue={l.jour}>{JOURS.map((j, n) => <option key={j} value={n + 1}>{j}</option>)}</select>
                  </label>
                  <label>Heure<input type="time" name="heure" min="05:00" max="22:00" defaultValue={l.heure} required /></label>
                  <label>
                    Matière
                    <select name="matiere" defaultValue={l.matiere}>
                      <option value="">Aucune</option>
                      {choix.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
                    </select>
                  </label>
                </fieldset>
              ))}
              <div className="lecons-formulaire">
                <BoutonConfirme message="Enregistrer cet emploi du temps ? Les élèves inscrits et les dates des leçons suivront." className="lecons-bouton">
                  Enregistrer
                </BoutonConfirme>
              </div>
            </form>
          </section>
        </>
      )}
    </main>
  );
}
