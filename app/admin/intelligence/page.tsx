import Link from "next/link";
import { AlertTriangle, CalendarDays, CircleDollarSign, KeyRound, Power, Wallet } from "lucide-react";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { etatCle } from "@/lib/ia/openrouter";
import BoutonConfirme from "@/app/BoutonConfirme";
import { activerAgent, reglerAvatarAgent, reglerEnveloppes, reglerModele, reglerModelesAgent, reglerModelesOffre, reglerModelesAdultesScolaires, reglerOffreAgent, reglerPaiements, reglerReglesAgent, reglerConversionTokens } from "./actions";
import Embleme from "./Embleme";
import { avatarTuteur, TUTEUR_AVATARS } from "@/lib/tuteurs";
import "./intelligence.css";

export const dynamic = "force-dynamic";

const ENVELOPPES = [
  { id: "pedagogie", nom: "Services pédagogiques" },
  { id: "administration", nom: "Agents administratifs" },
  { id: "tests", nom: "Tests et intégrations" },
];

const DEPARTEMENTS = [
  { id: "pedagogie", nom: "Département pédagogique" },
  { id: "concours", nom: "Département des concours" },
  { id: "administration", nom: "Département administratif" },
];

const MOTIFS = [
  ["hors_programme", "Hors du programme de la classe"],
  ["matiere", "Matière hors du parcours"],
  ["contournement", "Tentative de contournement"],
  ["precision", "Précision demandée"],
  ["programme_absent", "Programme pas encore disponible"],
  ["securite", "Message de protection affiché"],
];

const OFFRES: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };

type Agent = {
  id: string;
  name: string;
  role_title: string;
  description: string;
  department: string;
  for_students: boolean;
  first_wave: boolean;
  color: string;
  min_tier: string;
  rules: string;
  primary_model: string | null;
  fallback_model: string | null;
  ready: boolean;
  enabled: boolean;
  avatar_key: string | null;
};

const dollars = (n: number) =>
  `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 0.01 ? 6 : 2 })} $`;

type Synthese = {
  total: number;
  jour: number;
  mois: number;
  requetes: number;
  echecs: number;
  en_cours: number;
  enveloppes: Record<string, number>;
  agents: Record<string, number>;
  modeles: Record<string, number>;
};

function Carte({
  icone: Icone,
  titre,
  valeur,
  aide,
}: {
  icone: typeof Wallet;
  titre: string;
  valeur: string;
  aide: string;
}) {
  return (
    <div className="tdb-carte">
      <span className="tdb-carte-icone" aria-hidden="true"><Icone size={19} /></span>
      <p className="tdb-carte-titre">{titre}</p>
      <p className="tdb-carte-valeur">{valeur}</p>
      <p className="tdb-carte-aide">{aide}</p>
    </div>
  );
}

function Jauge({ titre, valeur, max }: { titre: string; valeur: number; max: number }) {
  const p = max > 0 ? Math.min(100, (valeur / max) * 100) : 0;
  return (
    <div>
      <div className="tdb-jauge-entete">
        <span>{titre}</span>
        <strong>{dollars(valeur)} / {dollars(max)}</strong>
      </div>
      <div className="tdb-jauge-piste" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={valeur} aria-label={titre}>
        <div className={`tdb-jauge-barre ${p >= 80 ? "is-haute" : ""}`} style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  await requirePrincipalAdmin();
  const { erreur, ok } = await searchParams;
  const admin = createAdminClient();
  const agentsAvecAvatarPromise = admin
    .from("ai_agents")
    .select("id, name, role_title, description, department, for_students, first_wave, color, min_tier, rules, primary_model, fallback_model, ready, enabled, avatar_key")
    .order("position");

  const [controle, budgets, agentsAvecAvatar, modeles, synthese, cle, perimetre, offres, affichage, offresAdultes] = await Promise.all([
    admin.from("ai_budget_control").select("*").maybeSingle(),
    admin.from("ai_budgets").select("envelope, cap_usd"),
    agentsAvecAvatarPromise,
    admin.from("ai_models").select("*").order("name"),
    admin.rpc("ai_usage_summary"),
    etatCle(process.env.OPENROUTER_API_KEY),
    admin.rpc("ai_scope_summary"),
    admin.from("ai_tier_models").select("tier, primary_model, fallback_model").order("tier"),
    admin.from("ai_display_settings").select("*").eq("singleton", true).maybeSingle(),
    admin.from("ai_school_adult_models").select("scope,primary_model,fallback_model").order("scope"),
  ]);
  const agents = agentsAvecAvatar.error?.code === "42703"
    ? await admin.from("ai_agents").select("id, name, role_title, description, department, for_students, first_wave, color, min_tier, rules, primary_model, fallback_model, ready, enabled").order("position").then((fallback) => ({
      ...fallback,
      data: fallback.data?.map((agent) => ({ ...agent, avatar_key: null })),
    }))
    : agentsAvecAvatar;

  const entete = (
    <div className="tdb-entete">
      <div>
        <p className="admin-eyebrow">CENTRE DE CONTRÔLE</p>
        <h2>LEI Intelligence</h2>
        <p>Agents, modèles et dépenses IA, à partir des données réelles.</p>
      </div>
    </div>
  );

  if (controle.error || budgets.error || agents.error || modeles.error || offres.error || synthese.error || !controle.data) {
    return (
      <div className="tdb">
        {entete}
        <div className="tdb-panneau">
          <h3><AlertTriangle size={18} aria-hidden="true" /> Données indisponibles</h3>
          <p className="tdb-vide">
            La base de données de LEI Intelligence n’est pas encore installée ou ne répond pas. Aucune requête payante
            n’est possible dans cet état.
          </p>
        </div>
      </div>
    );
  }

  const c = controle.data;
  const s = synthese.data as Synthese;
  const utilisable = Number(c.credit_usd) - Number(c.reserve_usd);
  const reste = Math.max(0, utilisable - Number(s.total));
  const plafond = (id: string) => Number(budgets.data?.find((b) => b.envelope === id)?.cap_usd ?? 0);
  const actifs = (agents.data ?? []).filter((a) => a.enabled).length;
  const raisonBlocage =
    cle.etat === "absente"
      ? "La clé du service IA n’est pas encore ajoutée sur le serveur."
      : actifs === 0
        ? "Aucun agent n’est actif pour le moment."
        : null;

  const programme = perimetre.data as { classes: { nom: string; lecons: number }[]; refus: Record<string, number> } | null;
  const liste = (agents.data ?? []) as Agent[];
  const nomModele = (id: string | null) => modeles.data?.find((m) => m.id === id)?.name;

  const carteAgent = (a: Agent) => (
    <article key={a.id} className={`tdb-carte lei-${a.id}`}>
      <div className="lei-entete">
        <Embleme id={a.id} couleur={a.color} />
        <div>
          <h4 className="lei-nom">{a.name}</h4>
          <p className="lei-fonction">{a.role_title}</p>
        </div>
      </div>
      <p className="lei-etats">
        <span className={`lei-etat ${a.enabled ? "is-actif" : ""}`}>
          {a.enabled ? "Actif" : a.ready ? "Prêt, désactivé" : "À construire"}
        </span>
        {a.first_wave && <span className="lei-etat">Prioritaire</span>}
        <span className="lei-etat">{a.for_students ? `Dès ${OFFRES[a.min_tier] ?? a.min_tier}` : "Administration"}</span>
      </p>
      <p className="tdb-carte-aide">{a.description}</p>
      <p className="tdb-carte-aide">
        {a.for_students ? "Modèle selon l’abonnement" : (nomModele(a.primary_model) ?? "Aucun modèle attribué")} · {dollars(Number(s.agents[a.id] ?? 0))}
      </p>
      {a.for_students && (
        <form action={reglerAvatarAgent} className="mt-3 flex items-end gap-2">
          <input type="hidden" name="id" value={a.id} />
          <label className="min-w-0 flex-1 text-xs">
            Avatar du tuteur
            <select name="avatar_key" defaultValue={a.avatar_key ?? ""} className="mt-1 w-full rounded border p-2">
              <option value="">Initiales</option>
              {Object.entries(TUTEUR_AVATARS).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
            </select>
          </label>
          <button aria-label={`Enregistrer l’avatar de ${a.name}`} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            OK
          </button>
          {avatarTuteur(a.avatar_key) ? <img src={avatarTuteur(a.avatar_key)!} alt="" width={36} height={36} className="lei-avatar-preview" /> : <span className="lei-avatar-preview lei-avatar-initials" aria-hidden="true">{a.name.slice(0, 2)}</span>}
        </form>
      )}
      {a.ready && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
          {a.enabled && !a.for_students && (
            <Link href={`/admin/intelligence/missions?agent=${a.id}`} className="rounded-lg bg-emerald-600 px-3 py-2 text-white hover:bg-emerald-700">
              Confier une mission<span className="sr-only"> à {a.name}</span>
            </Link>
          )}
          <form action={activerAgent}>
            <input type="hidden" name="id" value={a.id} />
            <input type="hidden" name="activer" value={a.enabled ? "non" : "oui"} />
            <button className="rounded-lg border px-3 py-2">{a.enabled ? "Désactiver" : "Activer"}<span className="sr-only"> {a.name}</span></button>
          </form>
        </div>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold">Régler {a.name}</summary>
        {a.for_students && (
          <form action={reglerOffreAgent} className="mt-3 flex items-end gap-2">
            <input type="hidden" name="id" value={a.id} />
            <label className="min-w-0 flex-1 text-xs">
              À partir de l’offre
              <select key={a.min_tier} name="min_tier" defaultValue={a.min_tier} className="mt-1 w-full rounded border p-2">
                {Object.entries(OFFRES).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
              </select>
            </label>
            <button aria-label={`Enregistrer l’offre de ${a.name}`} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              OK
            </button>
          </form>
        )}
        {!a.for_students && <form action={reglerModelesAgent} className="mt-3 flex flex-col gap-2">
          <input type="hidden" name="id" value={a.id} />
          {([["primary_model", "Modèle principal"], ["fallback_model", "Modèle de secours"]] as const).map(([champ, titre]) => (
            <label key={champ} className="text-xs">
              {titre}
              <select key={a[champ] ?? ""} name={champ} defaultValue={a[champ] ?? ""} className="mt-1 w-full rounded border p-2">
                <option value="">Aucun</option>
                {(modeles.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
          ))}
          <button className="self-start rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Enregistrer les modèles
          </button>
        </form>}
        <form action={reglerReglesAgent} className="mt-3 flex flex-col gap-2">
          <input type="hidden" name="id" value={a.id} />
          <label className="text-xs">
            Règles de mission
            <textarea name="rules" key={a.rules} defaultValue={a.rules} maxLength={2000} rows={7} className="mt-1 w-full rounded border p-2 text-sm" />
          </label>
          <button className="self-start rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Enregistrer les règles
          </button>
        </form>
      </details>
    </article>
  );

  return (
    <div className="tdb">
      {entete}
      {erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <div className="tdb-panneau">
        <h3>
          <Power size={18} aria-hidden="true" />
          Requêtes payantes : {c.paid_enabled ? "autorisées" : "arrêtées"}
        </h3>
        {!c.paid_enabled && <p className="tdb-vide">Motif : {c.stop_reason ?? "non précisé"}</p>}
        {c.paid_enabled ? (
          <form action={reglerPaiements}>
            <input type="hidden" name="activer" value="non" />
            <button className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800">
              Tout arrêter maintenant
            </button>
          </form>
        ) : raisonBlocage ? (
          <p className="tdb-vide">Activation impossible : {raisonBlocage}</p>
        ) : (
          <form action={reglerPaiements}>
            <input type="hidden" name="activer" value="oui" />
            <BoutonConfirme
              message="Autoriser les requêtes IA payantes dans la limite des plafonds ?"
              className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700"
            >
              Autoriser les requêtes payantes
            </BoutonConfirme>
          </form>
        )}
      </div>

      <div className="tdb-grille">
        <Carte icone={Wallet} titre="Budget restant" valeur={dollars(reste)} aide={`Sur ${dollars(utilisable)} utilisables, réserve de ${dollars(Number(c.reserve_usd))} exclue`} />
        <Carte icone={CircleDollarSign} titre="Dépensé aujourd’hui" valeur={dollars(Number(s.jour))} aide={`${s.en_cours} requête(s) en attente de coût`} />
        <Carte icone={CalendarDays} titre="Dépensé ce mois-ci" valeur={dollars(Number(s.mois))} aide={`${s.requetes} requête(s) facturée(s) au total, ${s.echecs} échec(s)`} />
        <Carte
          icone={KeyRound}
          titre="Clé du service IA"
          valeur={cle.etat === "ok" ? "Connectée" : cle.etat === "absente" ? "Absente" : "En erreur"}
          aide={
            cle.etat !== "ok"
              ? "Aucun appel possible"
              : cle.limite === null
                ? "Attention : aucun plafond n’est fixé sur la clé"
                : `Reste ${dollars(cle.reste ?? 0)} sur ${dollars(cle.limite)}`
          }
        />
      </div>

      <div className="tdb-deux">
        <div className="tdb-panneau">
          <h3>Consommation par enveloppe</h3>
          {ENVELOPPES.map((e) => (
            <Jauge key={e.id} titre={e.nom} valeur={Number(s.enveloppes[e.id] ?? 0)} max={plafond(e.id)} />
          ))}
          <p className="tdb-vide">
            Quand un coût n’est pas connu, le montant maximal réservé est compté.
          </p>
        </div>
        <div className="tdb-panneau">
          <h3>Conversion d’affichage des tokens</h3>
          {affichage.error || !affichage.data || !("conversion_tokens" in affichage.data) ? (
            <p>Le réglage de conversion est indisponible.</p>
          ) : (
            <form action={reglerConversionTokens} className="mb-6">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block">Nombre de tokens de référence
                  <input name="conversion_tokens" type="number" min={1} max={1000000} step={1} required
                    defaultValue={affichage.data.conversion_tokens}
                    aria-describedby="aide-conversion-tokens" className="mt-1 block w-full rounded border p-2" />
                </label>
                <label className="block">= Syllabes estimées
                  <input name="conversion_syllables" type="text" inputMode="decimal" maxLength={12}
                    defaultValue={affichage.data.conversion_syllables ?? ""}
                    aria-describedby="aide-conversion-tokens" className="mt-1 block w-full rounded border p-2" />
                </label>
                <label className="block">= Mots estimés
                  <input name="conversion_words" type="text" inputMode="decimal" maxLength={12}
                    defaultValue={affichage.data.conversion_words ?? ""}
                    aria-describedby="aide-conversion-tokens" className="mt-1 block w-full rounded border p-2" />
                </label>
              </div>
              <p id="aide-conversion-tokens" className="my-2 text-sm">Renseigne les syllabes, les mots ou les deux. Laisse un champ vide pour masquer cette équivalence. Le portefeuille reste décompté en tokens réels.</p>
              <button type="submit" className="rounded bg-emerald-700 px-3 py-2 font-semibold text-white">Enregistrer la conversion</button>
            </form>
          )}
        </div>
        <form action={reglerEnveloppes} className="tdb-panneau">
          <h3>Plafonds en dollars</h3>
          {ENVELOPPES.map((e) => (
            <label key={e.id} className="text-sm">
              {e.nom}
              <input name={e.id} inputMode="decimal" required defaultValue={plafond(e.id).toFixed(2).replace(".", ",")} className="mt-1 w-full rounded border p-2" />
            </label>
          ))}
          <p className="tdb-vide">Total maximum : {dollars(utilisable)}.</p>
          <button className="self-start rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
            Enregistrer les plafonds
          </button>
        </form>
      </div>

      <p className="tdb-section">Agents : {actifs} actif(s) sur {agents.data?.length ?? 0}</p>
      <p className="tdb-vide">
        Une offre donne accès à ses agents et à ceux des offres inférieures. Le nombre de questions par jour est celui
        réglé dans « Offres et prix ». Tu peux modifier la mission de chaque agent ; les règles de sécurité communes
        (protection des mineurs, données personnelles, aucune action sans validation) s’ajoutent toujours.
      </p>
      <p className="tdb-vide">Hiérarchie : propriétaire, puis X9, puis LEADER, puis les agents spécialisés.</p>
      <div className="lei-direction">{liste.filter((a) => a.department === "direction").map(carteAgent)}</div>
      {DEPARTEMENTS.map((d) => (
        <section key={d.id} className="grid gap-3">
          <h3 className="tdb-section">{d.nom}</h3>
          <div className="lei-agents">{liste.filter((a) => a.department === d.id).map(carteAgent)}</div>
        </section>
      ))}

      <p className="tdb-section">Respect du programme</p>
      <div className="tdb-deux">
        <div className="tdb-panneau">
          <h3>Leçons officielles validées</h3>
          {programme?.classes.length ? (
            <ul className="text-sm">
              {programme.classes.map((c) => <li key={c.nom}>{c.nom} : {c.lecons} leçon(s)</li>)}
            </ul>
          ) : (
            <p className="tdb-vide">
              {programme ? "Aucune pour le moment." : "Données indisponibles."} Un tuteur ne répond pas aux élèves d’une
              classe dont le programme n’est pas validé.
            </p>
          )}
          <Link href="/admin/intelligence/programmes" className="self-start font-semibold underline">
            Gérer les programmes
          </Link>
        </div>
        <div className="tdb-panneau">
          <h3>Questions refusées sur 7 jours</h3>
          <ul className="text-sm">
            {MOTIFS.map(([id, nom]) => <li key={id}>{nom} : {programme ? (programme.refus[id] ?? 0) : "—"}</li>)}
          </ul>
        </div>
      </div>

      <p className="tdb-section">Tuteurs scolaires : élèves majeurs vérifiés</p>
      <p className="tdb-vide">Toute classe scolaire, dès 18 ans après vérification. Standard ou Premium actif, ou LEI Spécial actif dans la matière de la leçon vérifiée. Aucune de ces attributions n’ouvre l’accès aux comptes gratuits, aux mineurs ni aux concours.</p>
      {offresAdultes.error ? <p className="tdb-vide">Ces réglages seront disponibles après la mise à jour de la base.</p> : null}
      <div className="tdb-grille">
        {(offresAdultes.data ?? []).map((o) => {
          const label = ({standard:"Standard",premium:"Premium",special_standard:"LEI Spécial Standard",special_premium:"LEI Spécial Premium"} as Record<string,string>)[o.scope] ?? o.scope;
          return (
            <form key={o.scope} action={reglerModelesAdultesScolaires} className="tdb-panneau">
              <input type="hidden" name="scope" value={o.scope} />
              <h3>{label}</h3>
              {([["primary_model","Modèle principal"],["fallback_model","Modèle de secours"]] as const).map(([champ,titre]) => (
                <label key={champ} className="text-sm">{titre}
                  <select key={o[champ] ?? ""} name={champ} defaultValue={o[champ] ?? ""} className="mt-1 w-full rounded border p-2">
                    <option value="">Aucun</option>
                    {(modeles.data ?? []).filter((m) => m.enabled || m.id === o[champ]).map((m) => <option key={m.id} value={m.id}>{m.name}{m.enabled ? "" : " (non autorisé)"}</option>)}
                  </select>
                </label>
              ))}
              <button className="self-start rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">Enregistrer<span className="sr-only"> {label}</span></button>
            </form>
          );
        })}
      </div>
      <p className="tdb-section">Modèles partagés selon l’abonnement</p>
      <p className="tdb-vide">
        Les tuteurs scolaires ne reprennent de cette liste que les modèles vérifiés pour les mineurs. Les limites d’âge des autres agents restent inchangées.
      </p>
      <div className="tdb-grille">
        {(offres.data ?? []).map((o) => (
          <form key={o.tier} action={reglerModelesOffre} className="tdb-panneau">
            <input type="hidden" name="tier" value={o.tier} />
            <h3>Offre {OFFRES[o.tier] ?? o.tier}</h3>
            {([["primary_model", "Modèle principal"], ["fallback_model", "Modèle de secours"]] as const).map(([champ, titre]) => {
              const choisi = modeles.data?.find((m) => m.id === o[champ]);
              return (
                <label key={champ} className="text-sm">
                  {titre}
                  <select key={o[champ] ?? ""} name={champ} defaultValue={o[champ] ?? ""} className="mt-1 w-full rounded border p-2">
                    {champ === "fallback_model" && <option value="">Aucun</option>}
                    {(modeles.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  {choisi && !choisi.enabled && (
                    <span className="tdb-carte-aide block">Bloqué : modèle non autorisé</span>
                  )}
                  {choisi?.enabled && !choisi.minors_verified && (
                    <span className="tdb-carte-aide block">
                      Non utilisé par les tuteurs scolaires depuis cette liste ; les autres agents gardent leurs conditions existantes.
                    </span>
                  )}
                </label>
              );
            })}
            <button className="self-start rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
              Enregistrer<span className="sr-only"> l’offre {OFFRES[o.tier] ?? o.tier}</span>
            </button>
          </form>
        ))}
      </div>

      <p className="tdb-section">Modèles</p>
      <p className="tdb-vide">
        Les modèles vérifiés restent soumis aux accès et budgets applicables. Pour les tuteurs scolaires, un modèle réservé aux adultes exige une majorité vérifiée et une offre payée éligible.
      </p>
      <div className="tdb-deux">
        {(modeles.data ?? []).map((m) => (
          <form key={m.id} action={reglerModele} className="tdb-panneau">
            <input type="hidden" name="id" value={m.id} />
            <h3>{m.name}</h3>
            <p className="tdb-vide">
              Nom technique : {m.id} · {m.vision ? "texte et images" : "texte"} · par million de tokens :{" "}
              {Number(m.input_usd_per_m).toLocaleString("fr-FR")} $ en entrée,{" "}
              {Number(m.output_usd_per_m).toLocaleString("fr-FR")} $ en sortie (relevé le{" "}
              {new Date(m.prices_checked_at).toLocaleDateString("fr-FR", { timeZone: "UTC" })}) · dépensé{" "}
              {dollars(Number(s.modeles[m.id] ?? 0))}
            </p>
            <label className="text-sm">
              Nom du modèle
              <input name="name" required minLength={2} maxLength={40} defaultValue={m.name} className="mt-1 w-full rounded border p-2" />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="enabled" defaultChecked={m.enabled} /> Modèle autorisé
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="minors_verified" defaultChecked={m.minors_verified} /> Conditions vérifiées
              pour un public mineur
            </label>
            <label className="text-sm">
              Justificatif et date (lien facultatif)
              <input name="terms_note" maxLength={500} defaultValue={m.terms_note ?? ""} className="mt-1 w-full rounded border p-2" />
            </label>
            <button className="self-start rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
              Enregistrer<span className="sr-only"> {m.name}</span>
            </button>
          </form>
        ))}
      </div>
    </div>
  );
}

