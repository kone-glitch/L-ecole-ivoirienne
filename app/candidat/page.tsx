import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import BoutonConfirme from "../BoutonConfirme";
import { listerConcours, parcoursDe, type Parcours } from "@/lib/concours";
import { dateFr, ETUDES, JOURS, MOMENTS, prochaineSeance, slugValide, STATUTS, statutConcours, statutReel } from "@/lib/concours/regles";
import { createClient } from "@/lib/supabase/server";
import { arreterParcours, choisirConcours, enregistrerEntretien } from "./actions";

export const metadata: Metadata = { title: "Mon concours | L’École Ivoirienne", robots: { index: false } };

function Entretien({ p }: { p: Parcours }) {
  return (
    <form action={enregistrerEntretien} className="grid gap-4">
      <input type="hidden" name="parcours" value={p.id} />
      <label className="text-sm font-bold">Ton niveau d’études
        <select name="niveau_etudes" required defaultValue={p.niveau_etudes ?? ""} className="concours-champ">
          <option value="" disabled>Choisir</option>
          {Object.entries(ETUDES).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
        </select>
      </label>
      <label className="text-sm font-bold">Diplôme obtenu (facultatif)<input name="diplome" maxLength={120} defaultValue={p.diplome ?? ""} className="concours-champ" /></label>
      {p.concours.specialites.length > 0 && (
        <label className="text-sm font-bold">Spécialité (facultatif)
          <select name="specialite_id" defaultValue={p.specialite_id ?? ""} className="concours-champ">
            <option value="">Pas encore décidé</option>
            {p.concours.specialites.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
          </select>
        </label>
      )}
      <label className="text-sm font-bold">Ce qui te pose le plus de difficultés (facultatif)<textarea name="difficultes" rows={2} maxLength={600} defaultValue={p.difficultes ?? ""} className="concours-champ" /></label>
      <label className="text-sm font-bold">Ton objectif (facultatif)<textarea name="objectifs" rows={2} maxLength={600} defaultValue={p.objectifs ?? ""} className="concours-champ" /></label>
      <fieldset>
        <legend className="text-sm font-bold">Tes jours de préparation (3 ou 4 conseillés)</legend>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {JOURS.map((j, i) => (
            <label key={j} className="flex items-center gap-2">
              <input type="checkbox" name="jour" value={i + 1} defaultChecked={p.entretien_le ? p.jours.includes(i + 1) : [2, 4, 6].includes(i + 1)} /> {j}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="text-sm font-bold">Moment préféré
        <select name="moment" required defaultValue={p.moment ?? "soir"} className="concours-champ">
          <option value="matin">Matin</option><option value="apres-midi">Après-midi</option><option value="soir">Soir</option>
        </select>
      </label>
      <button className="btn btn-primaire justify-self-start">{p.entretien_le ? "Mettre à jour" : "Valider mon planning"}</button>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string; concours?: string }> }) {
  const { erreur, ok, concours } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion?retour=/candidat");
  const [{ data: moi }, parcours, catalogue] = await Promise.all([
    supabase.from("profiles").select("full_name, role, level_id").eq("id", user.id).single(),
    parcoursDe(user.id),
    listerConcours(),
  ]);
  if (moi?.role === "admin") redirect("/admin/concours");
  const prenom = (moi?.full_name ?? "").split(" ")[0];
  const restants = (catalogue ?? []).filter((c) => !parcours.some((p) => p.concours.id === c.id));
  const demande = slugValide(concours) && restants.some((c) => c.slug === concours) ? concours : "";

  return (
    <main className="concours">
      <div className="concours-tete">
        <h1>Bonjour{prenom ? ` ${prenom}` : ""}</h1>
        {moi?.role === "parent" ? <Link href="/parent" className="btn btn-verre">Espace parent</Link>
          : moi?.level_id ? <Link href="/eleve" className="btn btn-verre">Espace élève</Link> : null}
      </div>
      {erreur && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-800">{ok}</p>}

      {parcours.map((p) => {
        const { agent } = p.concours;
        const seance = prochaineSeance(p.jours);
        const statut = statutConcours(p.concours.sessions);
        const limites = p.concours.sessions.filter((s) => s.fin && statutReel(s) !== "cloture");
        return (
          <section key={p.id} className="grid gap-4" aria-label={p.concours.nom}>
            <div className="concours-carte concours-tuteur" style={{ "--tuteur": agent.color } as CSSProperties}>
              <h2>{agent.name}, ton tuteur</h2>
              <p>
                {p.entretien_le
                  ? `Content de te retrouver${prenom ? `, ${prenom}` : ""}. Nous préparons : ${p.concours.nom}.`
                  : `Bonjour${prenom ? ` ${prenom}` : ""}, je suis ${agent.name}, une intelligence artificielle de L’École Ivoirienne. Tu as choisi : ${p.concours.nom}. Réponds à mes premières questions pour organiser ta préparation.`}
              </p>
              {seance && p.moment && (
                <p><strong>Prochaine séance :</strong> {seance.dans === 0 ? "aujourd’hui" : seance.dans === 1 ? "demain" : JOURS[seance.jour - 1]}, {MOMENTS[p.moment]}.</p>
              )}
            </div>
            <div className="concours-grille">
              <div className="concours-carte">
                <h2>Mon concours</h2>
                <p>{p.concours.nom}</p>
                <span className={`concours-statut ${statut === "ouvert" ? "is-ouvert" : ""}`}>{STATUTS[statut]}</span>
                {limites.map((s) => <p key={s.id}>{s.libelle}, date limite : {dateFr(s.fin!)}</p>)}
                <Link href={`/concours/${p.concours.slug}`} className="underline">Informations officielles</Link>
              </div>
              <div className="concours-carte">
                <h2>Mon planning</h2>
                {p.entretien_le && p.moment ? (
                  <>
                    <p>{p.jours.length} séance(s) par semaine, {MOMENTS[p.moment]} :</p>
                    <ul className="concours-liste">{p.jours.map((j) => <li key={j}>{JOURS[j - 1]}</li>)}</ul>
                  </>
                ) : <p className="concours-aide">Réponds à l’entretien de départ pour créer ton planning.</p>}
              </div>
              <div className="concours-carte">
                <h2>Ma préparation</h2>
                <p className="concours-aide">
                  Les cours, exercices, quiz, concours blancs et conversations avec {agent.name} ne sont pas encore ouverts.
                  Ils apparaîtront ici après validation du programme.
                </p>
              </div>
            </div>
            {p.entretien_le ? (
              <details className="concours-carte"><summary className="cursor-pointer font-bold">Modifier mes réponses et mon planning</summary><Entretien p={p} /></details>
            ) : (
              <div className="concours-carte"><h2>Entretien de départ</h2><Entretien p={p} /></div>
            )}
            <form action={arreterParcours}>
              <input type="hidden" name="parcours" value={p.id} />
              <BoutonConfirme message={`Arrêter la préparation « ${p.concours.nom} » ? Tes réponses sont conservées.`} className="text-sm underline">Arrêter ce parcours</BoutonConfirme>
            </form>
          </section>
        );
      })}

      {(parcours.length === 0 || demande) && (
        <section className="concours-carte">
          <h2>{parcours.length === 0 ? "Choisis ton concours" : "Ajouter un concours"}</h2>
          {restants.length === 0 ? <p className="concours-aide">Aucun concours n’est disponible pour le moment.</p> : (
            <form action={choisirConcours} className="grid gap-3">
              <label className="text-sm font-bold">Concours
                <select name="concours" required defaultValue={demande} className="concours-champ">
                  <option value="" disabled>Choisir</option>
                  {restants.map((c) => <option key={c.id} value={c.slug}>{c.nom}</option>)}
                </select>
              </label>
              <button className="btn btn-primaire justify-self-start">Commencer ma préparation</button>
            </form>
          )}
        </section>
      )}
      <p className="concours-avis">Cet espace ne remplace pas l’inscription officielle au concours auprès de l’organisateur.</p>
    </main>
  );
}
