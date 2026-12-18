import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPermission } from "@/lib/admin-access";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { classer } from "@/lib/classement";
import { elevesInscrits, notesClasse, suitLaMatiere, venuPourAutreChose } from "@/lib/classe-examens";
import { destinataires } from "@/lib/destinataires-examen";
import { dateLisible, dureeLisible, etatExamen } from "@/lib/examens";
import { createAdminClient } from "@/lib/supabase/admin";
import { publierClassement, publierQuiz, programmerPaiementGrand, modifierTarifGrand } from "../actions";
import TableauClassement from "../../classements/TableauClassement";
import EmailClasse from "./EmailClasse";
import { ChangerLien, NotesGiga } from "./Giga";
import Lancement from "./Lancement";
import { examenCheckoutDisponible } from "@/lib/paiement-examens";

export const dynamic = "force-dynamic";

const nom = (lien: unknown) => ([lien].flat()[0] as { name?: string } | undefined)?.name ?? "";
const champDate = (d: string | null) => (d ? new Date(d).toISOString().slice(0, 16) : "");

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ reglages?: string }> }) {
  const [{ id }, acces, { reglages }] = await Promise.all([params, requireAdminPermission("content:manage"), searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/quiz");
  const admin = createAdminClient();
  const { data: examen } = await admin
    .from("quiz")
    .select("id, title, level_id, subject_id, published, offre, duree_minutes, giga, prix_unitaire_xof, edition_paiement, paiements_fin, paiements_verrouilles, ouvre_le, ferme_le, communique, lien_groupe, classement_le, levels(name), subjects(name), quiz_questions(count)")
    .eq("id", id)
    .maybeSingle();
  if (!examen?.duree_minutes) redirect("/admin/quiz");
  const { data: redige } = await admin.from("examens_rediges").select("quiz_id").eq("quiz_id", id).maybeSingle();
  if (redige) redirect(`/admin/quiz/redige/${id}`);
  const total = (examen.quiz_questions as unknown as { count: number }[])[0]?.count ?? 0;
  const classe = nom(examen.levels);
  const etat = etatExamen(examen.ouvre_le, examen.ferme_le);
  const prix = examen.prix_unitaire_xof as number | null;
  const paiementDisponible = prix === null || examenCheckoutDisponible(prix);

  // Noms et adresses des élèves : réservés aux administrateurs qui peuvent consulter les utilisateurs.
  const voirEleves = acces.isPrincipal || hasAdminPermission(acces.permissions, "users:read");
  const liste = examen.published && voirEleves ? await destinataires(examen.level_id, examen.subject_id, examen.offre) : null;
  const { data: copies } = examen.published
    ? await admin
        .from("examen_sessions")
        .select("student_id, termine, ends_at, quiz_attempts(score, total)")
        .eq("quiz_id", id)
        .gte("started_at", examen.ouvre_le)
    : { data: null };
  const rendues = (copies ?? []).filter((c) => c.termine || Date.parse(c.ends_at) < Date.now()).length;

  // Classement : après la fermeture, même si l'examen est déjà reverrouillé.
  const termine = Boolean(examen.ferme_le) && Date.parse(examen.ferme_le) <= Date.now();
  const commence = Boolean(examen.ouvre_le) && Date.parse(examen.ouvre_le) <= Date.now();
  const [inscrits, notes] =
    voirEleves && commence
      ? await Promise.all([
          elevesInscrits(examen.level_id),
          admin
            .from("quiz_attempts")
            .select("student_id, score")
            .eq("quiz_id", id)
            .eq("examen", true)
            .gte("created_at", examen.ouvre_le)
            .then(({ data }) => data),
        ])
      : [null, null];
  // Pour le report de notes : aucun achat en attente ne donne le droit de participer.
  const { data: paiementsActuels } = prix !== null && voirEleves && examen.ouvre_le
    ? await admin.from("examen_paiements").select("eleve_id, etat").eq("quiz_id", id)
      .eq("edition", examen.edition_paiement).eq("fournisseur", "saspay").eq("etat", "confirme")
    : { data: null };
  const paye = new Map((paiementsActuels ?? []).map((p) => [p.eleve_id, p.etat]));
  const copiesNotees = voirEleves && termine ? await notesClasse(examen.level_id, id) : null;
  const classement = inscrits && copiesNotees ? classer(inscrits, copiesNotees) : null;

  // Saisie des notes : ceux qui suivent la matière, puis les autres comptes sans abonnement en cours.
  const aNoter = (inscrits ?? [])
    .map((e) => {
      const note = notes?.find((n) => n.student_id === e.eleveId);
      return {
        eleveId: e.eleveId,
        nom: e.nom,
        special: e.special,
        note: note ? String(Number(note.score)).replace(".", ",") : "",
        principal: Boolean(note) || (prix === null ? suitLaMatiere(e, examen.subject_id, examen.offre) : paye.get(e.eleveId) === "confirme"),
        exclu: !note && (prix === null ? venuPourAutreChose(e, examen.subject_id, examen.offre) : paye.get(e.eleveId) !== "confirme"),
      };
    })
    .filter((e) => !e.exclu);

  const site = process.env.SITE_URL || "https://ecoleivoirienne.online";
  const message = examen.published
    ? [
        `${examen.giga ? "Giga examen" : "Examen blanc"} : ${examen.title} (${classe}, ${nom(examen.subjects)})`,
        examen.communique,
        `Ouverture : ${dateLisible(examen.ouvre_le)}\nFermeture : ${dateLisible(examen.ferme_le)}\nDurée : ${dureeLisible(examen.duree_minutes)}`,
        `Pour composer, l’élève se connecte ici : ${site}/eleve/examens`,
      ].filter(Boolean).join("\n\n")
    : "";

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <Link href="/admin/quiz" className="text-sm text-emerald-700 underline">← Quiz et examens blancs</Link>
      <header className="mb-6 mt-3">
        <h1 className="font-display text-3xl font-bold leading-tight">{examen.title}</h1>
        <p className="mt-1 text-slate-600">
          {examen.giga ? "Giga examen" : "Examen blanc"} de {dureeLisible(examen.duree_minutes)} · {classe} · {nom(examen.subjects)} · sujet {examen.offre === "premium" ? "Premium" : "Standard"} ·{" "}
          {examen.giga ? "sujet à rédiger" : `${total} question${total > 1 ? "s" : ""}`}
        </p>
      </header>

      {prix !== null ? <section className="mb-6 rounded-lg border p-4">
        <h2 className="font-semibold">Paiement à l’unité : {prix} FCFA</h2>
        {acces.isPrincipal && !termine ? <form action={modifierTarifGrand} className="mt-3 flex flex-wrap gap-2">
          <input type="hidden" name="id" value={examen.id} />
          <label>Nouveau tarif <select name="tarif" defaultValue={prix} className="rounded border p-2">
            <option value="200">200 FCFA</option><option value="250">250 FCFA</option>
          </select></label>
          <button className="rounded bg-emerald-900 px-3 py-2 text-white">Modifier le tarif</button>
          <p className="w-full">Le nouveau prix s’applique seulement aux nouvelles commandes.</p>
        </form> : null}
        {reglages === "tarif" ? <p role="status">Tarif enregistré pour les nouvelles commandes.</p> : reglages === "tarif-erreur" ? <p role="alert">Le tarif n’a pas été modifié.</p> : null}
        <form action={programmerPaiementGrand} className="mt-3 grid gap-3">
          <input type="hidden" name="id" value={examen.id} />
          {examen.ouvre_le ? <>
            <label>Ouverture commune (Abidjan)<input name="ouvre" type="datetime-local" required defaultValue={champDate(examen.ouvre_le)} /></label>
            <label>Fermeture commune (Abidjan)<input name="ferme" type="datetime-local" required defaultValue={champDate(examen.ferme_le)} /></label>
            <label>Fin des inscriptions (facultative)<input name="fin_paiements" type="datetime-local" defaultValue={champDate(examen.paiements_fin)} /></label>
            <p>Sans date de fin, les inscriptions ferment dix minutes après l’ouverture, au plus tard à la fermeture de l’épreuve.</p>
          </> : <p>Programmez d’abord l’épreuve ci-dessous pour régler ses heures.</p>}
          <label><input name="verrouille" type="checkbox" defaultChecked={examen.paiements_verrouilles} /> Verrouiller les règlements</label>
          <p>Ce verrou ne retire aucun droit déjà payé et ne ferme pas le sujet. Les paiements engagés restent vérifiables.</p>
          <button className="rounded bg-emerald-900 px-3 py-2 text-white">Enregistrer les horaires et paiements</button>
        </form>
        {reglages === "ok" ? <p role="status">Réglages enregistrés.</p> : reglages === "erreur" ? <p role="alert">Les dates sont invalides ou l’épreuve est terminée. Aucun réglage n’a été modifié.</p> : null}
        {!paiementDisponible ? <p role="status">Ce tarif n’est pas disponible avec le paiement configuré. Ne lancez pas cet examen.</p> : null}
      </section> : null}

      {!examen.published ? (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Déverrouiller l’examen</h2>
          <p className="mb-3 text-sm text-slate-600">
            Tant que l’examen est verrouillé, les élèves voient seulement son titre avec un cadenas. Les heures sont celles de Côte d’Ivoire.
            {examen.ouvre_le ? " Pour prolonger le dernier examen sans faire recommencer les élèves, gardez la même ouverture et changez seulement la fermeture." : ""}
          </p>
          <Lancement
            id={examen.id}
            giga={examen.giga}
            ouvre={champDate(examen.ouvre_le)}
            ferme={champDate(examen.ferme_le)}
            communique={examen.communique ?? ""}
            lien={examen.lien_groupe ?? ""}
            classe={classe}
          />
          <Link href={`/admin/quiz?id=${examen.id}`} className="mt-4 inline-block text-sm text-emerald-700 underline">Modifier le sujet</Link>
        </section>
      ) : (
        <>
          <section className="mb-8 rounded-lg border bg-white p-4">
            <p className="font-semibold">
              {etat === "avenir" ? "Programmé : il se déverrouille tout seul à l’ouverture." : etat === "ouvert" ? "Ouvert : les élèves composent." : "Terminé : plus personne ne peut composer."}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Ouverture : {dateLisible(examen.ouvre_le)}<br />Fermeture : {dateLisible(examen.ferme_le)}
            </p>
            {examen.giga ? (
              <div className="mt-3">
                <ChangerLien id={examen.id} lien={examen.lien_groupe} />
                {etat === "ferme" ? <p className="mt-2 text-sm text-slate-600">Le lien n’est plus montré aux élèves. Pensez à fermer le groupe dans WhatsApp.</p> : null}
              </div>
            ) : null}
            <form action={publierQuiz} className="mt-3">
              <input type="hidden" name="id" value={examen.id} />
              <input type="hidden" name="publier" value="non" />
              <button className="rounded bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">Verrouiller maintenant</button>
            </form>
          </section>

          <section className="mb-8">
            <h2 className="mb-2 text-lg font-semibold">Prévenir par email</h2>
            {!voirEleves ? (
              <p className="text-sm text-slate-600">Il faut la permission « Consulter les utilisateurs » pour voir les adresses.</p>
            ) : !liste ? (
              <p role="alert" className="text-sm text-red-700">Les adresses n’ont pas pu être chargées. Rechargez la page.</p>
            ) : (
              <>
                <p className="mb-3 text-sm text-slate-600">
                  {liste.eleves.filter((e) => e.joignable).length} élève(s) sur {liste.eleves.length} joignable(s), par leur email ou celui de
                  leur parent. Le bouton ouvre votre messagerie avec les adresses en copie cachée : c’est vous qui envoyez. Tous voient le
                  communiqué dans leur espace.
                </p>
                <EmailClasse adresses={liste.adresses} sujet={`Examen : ${examen.title}`} message={message} />
              </>
            )}
          </section>

          {examen.giga ? null : (
          <section className="mb-8">
            <h2 className="mb-2 text-lg font-semibold">Copies</h2>
              <>
                <p className="mb-3 text-sm text-slate-600">
                  {rendues} rendue(s), {(copies?.length ?? 0) - rendues} en cours{liste ? `, ${liste.eleves.length} élève(s) dans la classe` : ""}.
                </p>
                {liste ? (
                  <ul className="divide-y rounded-lg border bg-white">
                    {liste.eleves.map((e) => {
                      const copie = copies?.find((c) => c.student_id === e.id);
                      const note = [copie?.quiz_attempts].flat()[0] as { score: number; total: number } | null | undefined;
                      return (
                        <li key={e.id} className="flex justify-between gap-3 p-3 text-sm">
                          <span className="min-w-0 break-words">{e.nom}</span>
                          <strong className="shrink-0">
                            {!copie
                              ? "Pas commencé"
                              : note
                                ? `${Number(note.score).toLocaleString("fr-FR")}/${Number(note.total).toLocaleString("fr-FR")}`
                                : Date.parse(copie.ends_at) < Date.now()
                                  ? "Temps écoulé"
                                  : "Compose"}
                          </strong>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </>
          </section>
          )}
        </>
      )}

      {examen.giga && commence && inscrits ? (
        <section className="mb-8 mt-8">
          <h2 className="mb-2 text-lg font-semibold">Notes des copies reçues</h2>
          <NotesGiga
            id={examen.id}
            eleves={aNoter.filter((e) => e.principal)}
            autres={aNoter.filter((e) => !e.principal)}
          />
        </section>
      ) : null}

      {termine && voirEleves ? (
        <section className="mt-8">
          <h2 className="mb-2 text-lg font-semibold">Classement</h2>
          {!classement ? (
            <p role="alert" className="text-sm text-red-700">Le classement n’a pas pu être calculé. Rechargez la page.</p>
          ) : (
            <>
              <TableauClassement classement={classement} />
              {examen.giga && classement.lignes.length ? (
                <form action={publierClassement} className="mt-3">
                  <input type="hidden" name="id" value={examen.id} />
                  <input type="hidden" name="publier" value={examen.classement_le ? "non" : "oui"} />
                  <button className="rounded bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">
                    {examen.classement_le ? "Cacher les notes aux élèves" : "Envoyer les notes et les rangs aux élèves"}
                  </button>
                  <p className="mt-2 text-sm text-slate-600">
                    Tant que vous ne les envoyez pas, les élèves ne voient ni leur note ni leur rang.
                  </p>
                </form>
              ) : null}
              <p className="mt-2 text-sm text-slate-600">
                Chaque élève voit son rang. Pour montrer ou masquer la liste à tous :{" "}
                <Link href="/admin/classements" className="text-emerald-700 underline">réglages du classement</Link>.
              </p>
            </>
          )}
        </section>
      ) : null}
    </main>
  );
}
