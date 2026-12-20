import Link from "next/link";
import { ArrowLeft, CalendarClock, FileUp, Lock, LockOpen } from "lucide-react";
import BoutonConfirme from "../../BoutonConfirme";
import { requireAdminPermission } from "@/lib/admin-access";
import { estSujetBacGeneral, nomLeconClassee, sansNumeroLecon } from "@/lib/lecons";
import { comparerLecons, numeroInterneLecon, numerosAffiches } from "@/lib/ordre-lecons";
import { blocLeconPC, estPhysiqueChimieTerminaleD, NOM_BLOC_PC, positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import { DELAIS, dateHeure, RYTHMES } from "@/lib/publication-lecons";
import { createAdminClient } from "@/lib/supabase/admin";
import { ajouterLecons, gererLecon, programmerMatiere, reglerOrdreLecons } from "./actions";
import "./lecons.css";

export const dynamic = "force-dynamic";

type Etat = { level_id: number; subject_id: number; total: number; publiees: number; programmees: number };
type Texte = {
  id: string; title: string; type: string; access_tier: string; published: boolean; publier_le: string | null; lecon_no: number; cle_lecon: string | null;
};

const OFFRES: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const RANG = ["gratuit", "standard", "premium"];
const numero = (v?: string) => (/^[1-9]\d{0,5}$/.test(v ?? "") ? Number(v) : null);
const s = (n: number) => (n > 1 ? "s" : "");

function Compte({ etats }: { etats: Etat[] }) {
  const somme = (champ: "total" | "publiees" | "programmees") => etats.reduce((n, e) => n + e[champ], 0);
  const [total, publiees, programmees] = [somme("total"), somme("publiees"), somme("programmees")];
  return (
    <span className="lecons-compte">
      {total ? `${total} leçon${s(total)} · ${publiees} publiée${s(publiees)}${programmees ? ` · ${programmees} programmée${s(programmees)}` : ""}` : "Aucune leçon"}
    </span>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ classe?: string; matiere?: string; bloc?: string; erreur?: string; ok?: string }> }) {
  await requireAdminPermission("content:manage");
  const params = await searchParams;
  const admin = createAdminClient();
  const [{ data: niveaux, error: erreurNiveaux }, { data: matieres, error: erreurMatieres }, { data: etatsLus, error: erreurEtats }] = await Promise.all([
    admin.from("levels").select("id, name").eq("is_open", true).order("position").order("name"),
    admin.from("subjects").select("id, name").order("name"),
    admin.rpc("lecons_etat"),
  ]);
  const etats = (etatsLus ?? []) as Etat[];
  const classe = niveaux?.find((n) => n.id === numero(params.classe));
  const deClasse = etats.filter((e) => e.level_id === classe?.id);
  const matiere = classe ? matieres?.find((m) => m.id === numero(params.matiere) && deClasse.some((e) => e.subject_id === m.id)) : undefined;

  const lecture = classe && matiere
    ? await admin.from("resources").select("id, title, type, access_tier, published, publier_le, lecon_no, cle_lecon")
        .eq("level_id", classe.id).eq("subject_id", matiere.id).not("lecon_no", "is", null).order("lecon_no").limit(1000)
    : null;
  const ordre = classe && matiere ? await lireOrdreLecons(classe.id, matiere.id) : null;
  const positions = matiere ? ordre?.positions[matiere.id] ?? {} : {};
  const lecons = new Map<number, Texte[]>();
  for (const t of (lecture?.data ?? []) as Texte[]) {
    const no = numeroInterneLecon(t.lecon_no);
    // Un numéro porté par un ancien exercice transversal ne crée plus une
    // fausse leçon dans l'administration.
    if (no === null || estSujetBacGeneral(t.type, t.title) || (!t.cle_lecon && t.type !== "cours")) continue;
    const texte = { ...t, lecon_no: no };
    lecons.set(no, [...(lecons.get(no) ?? []), texte]);
  }
  const pcSepare = estPhysiqueChimieTerminaleD(classe?.id, matiere?.id) && !ordre?.erreur && Object.keys(positions).length > 0;
  const bloc = pcSepare && params.bloc !== "gestion" ? (params.bloc === "chimie" ? "chimie" : "physique") : null;
  const matiereVisible = bloc ? NOM_BLOC_PC[bloc] : matiere?.name;
  const leconsTriees = [...lecons].filter(([no]) => !bloc || blocLeconPC(classe?.id, matiere?.id, positions, no) === bloc || (bloc === "physique" && !positions[no])).sort(([a], [b]) => comparerLecons(positions, a, b));
  const verrouillees = leconsTriees.map(([, textes]) => textes).filter((textes) => textes.some((t) => !t.published)).length;
  const enErreur = erreurNiveaux || erreurMatieres || erreurEtats || lecture?.error;

  return (
    <main className="tdb">
      <header className="tdb-entete">
        <div>
          <h2>{classe ? (matiere ? `${classe.name} · ${matiereVisible}` : classe.name) : "Leçons"}</h2>
          <p>
            {matiere
              ? "Publie une leçon maintenant, ou choisis l’heure : elle se publiera seule. Les heures sont celles d’Abidjan."
              : classe ? "Choisis une matière." : "Les élèves voient seulement les leçons que tu publies. Choisis une classe."}
          </p>
        </div>
      </header>
      {classe && (
        <Link href={matiere ? `/admin/lecons?classe=${classe.id}` : "/admin/lecons"} className="lecons-retour">
          <ArrowLeft size={16} aria-hidden="true" /> {matiere ? `Matières de ${classe.name}` : "Toutes les classes"}
        </Link>
      )}
      {!matiere && (
        <Link href={classe ? `/admin/lecons/emploi?classe=${classe.id}` : "/admin/lecons/emploi"} className="lecons-retour">
          <CalendarClock size={16} aria-hidden="true" /> {classe ? "Emploi du temps de cette classe" : "Emplois du temps des classes"}
        </Link>
      )}
      {params.erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{params.erreur}</p>}
      {params.ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{params.ok}</p>}
      {enErreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">Les leçons n’ont pas pu être lues. Recharge la page.</p>}

      {!classe && (
        <ul className="lecons-grille">
          {(niveaux ?? []).map((n) => (
            <li key={n.id}>
              <Link href={`/admin/lecons?classe=${n.id}`} className="lecons-choix">
                <strong>{n.name}</strong>
                <Compte etats={etats.filter((e) => e.level_id === n.id)} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {classe && !matiere && !enErreur && (deClasse.length ? (
        <ul className="lecons-grille">
          {(matieres ?? []).filter((m) => deClasse.some((e) => e.subject_id === m.id)).flatMap((m) => estPhysiqueChimieTerminaleD(classe.id, m.id)
            ? [<li key={m.id} className="tdb-panneau">
              <h3 className="font-semibold">Physique-Chimie</h3>
              <nav className="lecon-onglets" aria-label="Physique-Chimie">
                {(["physique", "chimie"] as const).map((b) => (
                  <Link key={b} href={`/admin/lecons?classe=${classe.id}&matiere=${m.id}&bloc=${b}`}>{NOM_BLOC_PC[b]}</Link>
                ))}
              </nav>
            </li>] : [
            <li key={m.id}>
              <Link href={`/admin/lecons?classe=${classe.id}&matiere=${m.id}`} className="lecons-choix">
                <strong>{m.name}</strong>
                <Compte etats={deClasse.filter((e) => e.subject_id === m.id)} />
              </Link>
            </li>
          ])}
        </ul>
      ) : <p className="tdb-vide">Aucune leçon pour cette classe. Ajoute-les avec un fichier, depuis la liste des classes.</p>)}

      {classe && matiere && (
        <>
          {pcSepare && <nav className="lecon-onglets" aria-label="Physique et chimie">
            {(["physique", "chimie"] as const).map((b) => <Link key={b}
              href={`/admin/lecons?classe=${classe.id}&matiere=${matiere.id}&bloc=${b}`}
              className={b === bloc ? "is-actif" : ""} aria-current={b === bloc ? "page" : undefined}>{NOM_BLOC_PC[b]}</Link>)}
            <Link href={`/admin/lecons?classe=${classe.id}&matiere=${matiere.id}&bloc=gestion`}
              className={!bloc ? "is-actif" : ""} aria-current={!bloc ? "page" : undefined}>Gestion commune</Link>
          </nav>}
          {!bloc && verrouillees > 1 && (
            <details className="tdb-panneau">
              <summary className="lecons-resume">
                <CalendarClock size={18} aria-hidden="true" /> Programmer les {verrouillees} leçons verrouillées
              </summary>
              <form action={programmerMatiere} className="lecons-formulaire">
                <input type="hidden" name="classe" value={classe.id} />
                <input type="hidden" name="matiere" value={matiere.id} />
                <label>Première leçon le<input type="datetime-local" name="quand" required /></label>
                <label>
                  Rythme
                  <select name="rythme" defaultValue="jour">
                    {Object.entries(RYTHMES).map(([v, nom]) => <option key={v} value={v}>{nom}</option>)}
                  </select>
                </label>
                <BoutonConfirme message={`Programmer ${verrouillees} leçons ? Les heures déjà choisies seront remplacées.`} className="lecons-bouton">
                  Programmer tout
                </BoutonConfirme>
              </form>
            </details>
          )}
          {!bloc && !ordre?.erreur && leconsTriees.length > 0 ? (
            <details className="tdb-panneau">
              <summary className="lecons-resume">Classer les leçons</summary>
              <form action={reglerOrdreLecons} className="grid gap-3">
                <input type="hidden" name="classe" value={classe.id} />
                <input type="hidden" name="matiere" value={matiere.id} />
                <p>Indique la position dans le programme. Laisse vide pour placer une leçon après les leçons classées.</p>
                {pcSepare && <p>Les positions 1 à 15 appartiennent à la Physique. La Chimie commence à la position 16, affichée comme leçon 1.</p>}
                {leconsTriees.map(([no, textes]) => (
                  <label key={no} className="flex items-center gap-3">
                    <input className="w-20 rounded border px-2 py-1" type="number" min={1} max={200} step={1}
                      name={`rang-${no}`} defaultValue={positions[no] ?? ""} />
                    <span>{sansNumeroLecon(textes.find((t) => t.type === "cours")?.title ?? textes[0].title)}</span>
                  </label>
                ))}
                <button className="lecons-bouton">Enregistrer l’ordre</button>
              </form>
            </details>
          ) : null}
          <ol className="lecons-liste">
            {leconsTriees.map(([no, recus]) => {
              const textes = [...recus].sort((a, b) => RANG.indexOf(a.access_tier) - RANG.indexOf(b.access_tier));
              const positionsVisibles = positionsAfficheesPC(classe.id, matiere.id, positions, no);
              const numeroVisible = Object.keys(positions).length ? numerosAffiches(positionsVisibles)[no] : no;
              const nomVisible = numeroVisible ? `la leçon ${numeroVisible}` : "ce complément";
              const titreVisible = nomLeconClassee(positionsVisibles, no, textes.find((t) => t.type === "cours")?.title ?? textes[0].title);
              const publiee = textes.every((t) => t.published);
              const le = publiee ? null : textes.find((t) => t.publier_le)?.publier_le;
              const champs = (action: string) => (
                <>
                  <input type="hidden" name="classe" value={classe.id} />
                  <input type="hidden" name="matiere" value={matiere.id} />
                  <input type="hidden" name="no" value={no} />
                  <input type="hidden" name="action" value={action} />
                  {pcSepare && <input type="hidden" name="bloc" value={bloc ?? "gestion"} />}
                </>
              );
              return (
                <li key={no} id={`lecon-${no}`} className="tdb-panneau lecon">
                  <div className="lecon-tete">
                    <h3><Link href={`/admin/lecons/lecon?classe=${classe.id}&matiere=${matiere.id}&no=${no}`}>{titreVisible}</Link></h3>
                    {!numeroVisible ? <span className="lecons-compte">Complément</span> : null}
                    <span className={`lecon-etat ${publiee ? "is-publiee" : le ? "is-programmee" : ""}`}>
                      {publiee ? <LockOpen size={14} aria-hidden="true" /> : le ? <CalendarClock size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
                      {publiee ? "Publiée" : le ? `Programmée : ${dateHeure(le)}` : "Verrouillée"}
                    </span>
                  </div>
                  {textes.map((t) => (
                    <div key={t.id} className="lecon-texte">
                      <span>{t.type === "exercice" ? "Exercices" : "Cours"}, offre {OFFRES[t.access_tier] ?? t.access_tier}</span>
                      <Link href={`/admin/document/${t.id}`}>Lire<span className="sr-only"> : {nomVisible}, {sansNumeroLecon(t.title)}</span></Link>
                      <Link href={`/admin/document/${t.id}#modifier`}>Modifier<span className="sr-only"> : {nomVisible}, {sansNumeroLecon(t.title)}</span></Link>
                    </div>
                  ))}
                  <div className="lecon-actions">
                    {publiee ? (
                      <form action={gererLecon}>
                        {champs("verrouiller")}
                        <BoutonConfirme message={`Verrouiller ${nomVisible} ? Les élèves ne la verront plus.`} className="lecons-bouton is-discret">
                          <Lock size={16} aria-hidden="true" /> Verrouiller
                        </BoutonConfirme>
                      </form>
                    ) : (
                      <>
                        <form action={gererLecon}>
                          {champs("publier")}
                          <BoutonConfirme message={`Publier ${nomVisible} maintenant ?`} className="lecons-bouton">
                            <LockOpen size={16} aria-hidden="true" /> Publier maintenant
                          </BoutonConfirme>
                        </form>
                        {le && (
                          <form action={gererLecon}>
                            {champs("verrouiller")}
                            <button className="lecons-bouton is-discret">Annuler l’heure</button>
                          </form>
                        )}
                        <details className="lecon-heure">
                          <summary className="lecons-resume">
                            <CalendarClock size={16} aria-hidden="true" /> {le ? "Changer l’heure" : "Choisir l’heure"}
                            <span className="sr-only"> pour {nomVisible}</span>
                          </summary>
                          <form action={gererLecon} className="lecons-formulaire">
                            {champs("delai")}
                            <label>
                              Publier dans
                              <select name="dans" defaultValue="2">
                                {DELAIS.map((h) => (
                                  <option key={h} value={h}>{h < 24 ? `${h} heure${s(h)}` : `${h / 24} jour${s(h / 24)}`}</option>
                                ))}
                              </select>
                            </label>
                            <button className="lecons-bouton">Valider</button>
                          </form>
                          <form action={gererLecon} className="lecons-formulaire">
                            {champs("date")}
                            <label>Ou à cette date<input type="datetime-local" name="quand" required /></label>
                            <button className="lecons-bouton">Valider</button>
                          </form>
                        </details>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}

      {!classe && (
        <details className="tdb-panneau">
          <summary className="lecons-resume"><FileUp size={18} aria-hidden="true" /> Ajouter des leçons avec un fichier</summary>
          <p className="lecons-compte">Les nouvelles leçons entrent verrouillées. Une leçon déjà présente est corrigée et garde son état.</p>
          <form action={ajouterLecons} className="lecons-formulaire">
            <label>Fichier de leçons<input type="file" name="fichier" accept=".json,application/json" required /></label>
            <button className="lecons-bouton">Ajouter les leçons</button>
          </form>
        </details>
      )}
    </main>
  );
}
