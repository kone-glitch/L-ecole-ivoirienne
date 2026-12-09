
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import BoutonConfirme from "../../BoutonConfirme";
import { supprimerUne, purger, regler } from "./actions";

const mo = (o: number) => (Number(o) / 1048576).toFixed(2);

const heure = (d: string) => {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "Date inconnue";

  return date.toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const nombre = (n: number) =>
  new Intl.NumberFormat("fr-FR").format(Number(n) || 0);

type Ligne = {
  id: string;
  titre: string | null;
  eleve: string;
  cree: string;
  derniere: string | null;
  nb_messages: number;
};

function Statistique({
  titre,
  valeur,
  description,
  symbole,
}: {
  titre: string;
  valeur: string;
  description: string;
  symbole: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{titre}</p>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-lg text-emerald-700">
          {symbole}
        </span>
      </div>

      <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
        {valeur}
      </p>

      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  const { erreur, ok } = await searchParams;

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (moi?.role !== "admin") redirect("/parent");

  const { data: stats } = await supabase.rpc(
    "admin_conversation_stats"
  );

  const s = (
    (stats ?? []) as {
      conversations: number;
      messages: number;
      taille: number;
    }[]
  )[0];

  const { data: liste } = await supabase.rpc(
    "admin_conversations_list",
    { p_limit: 200 }
  );

  const lignes = (liste ?? []) as Ligne[];

  const { data: reglage } = await createAdminClient()
    .from("app_settings")
    .select("value")
    .eq("key", "conversation_retention_days")
    .maybeSingle();

  const retention = Math.max(
    0,
    Math.min(3650, Number(reglage?.value ?? 0) || 0)
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <div className="mx-auto max-w-7xl space-y-8">

        {/* EN-TÊTE */}
        <header className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm text-slate-500">
              <Link
                href="/admin"
                className="transition hover:text-emerald-700"
              >
                Administration
              </Link>
              <span>/</span>
              <span className="font-medium text-slate-700">
                Conversations
              </span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              Gestion des conversations
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Gérez le stockage, la conservation et les conversations des élèves.
            </p>
          </div>

          <Link
            href="/admin"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:text-emerald-700"
          >
            <span aria-hidden="true">←</span>
            Retour au tableau de bord
          </Link>
        </header>

        {/* MESSAGES */}
        {erreur && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700"
          >
            {erreur}
          </div>
        )}

        {ok && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"
          >
            {ok}
          </div>
        )}

        {/* STATISTIQUES */}
        <section>
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-900">
              Vue générale
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              État actuel du stockage des conversations.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Statistique
              titre="Conversations"
              valeur={nombre(s?.conversations ?? 0)}
              description="Total des conversations"
              symbole="▤"
            />

            <Statistique
              titre="Messages"
              valeur={nombre(s?.messages ?? 0)}
              description="Messages enregistrés"
              symbole="✉"
            />

            <Statistique
              titre="Stockage utilisé"
              valeur={`${mo(s?.taille ?? 0)} Mo`}
              description="Espace occupé par les conversations"
              symbole="◫"
            />
          </div>
        </section>

        {/* GESTION DE LA CONSERVATION */}
        <section>
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-900">
              Conservation des données
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Configurez les règles de nettoyage des conversations.
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">

            {/* CONFIGURATION */}
            <form
              action={regler}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="mb-5 flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-xl text-emerald-700">
                  ◷
                </div>

                <div>
                  <h3 className="font-bold text-slate-900">
                    Suppression automatique
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Définissez la durée de conservation des conversations inactives.
                  </p>
                </div>
              </div>

              <label
                htmlFor="jours-reglage"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Durée de conservation (jours)
              </label>

              <div className="flex flex-wrap gap-3">
                <input
                  id="jours-reglage"
                  name="jours"
                  type="number"
                  min={0}
                  max={3650}
                  required
                  defaultValue={retention}
                  className="w-32 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
                />

                <button
                  type="submit"
                  className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800"
                >
                  Enregistrer
                </button>
              </div>

              <div className="mt-5 rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-medium text-slate-500">
                  CONFIGURATION ACTUELLE
                </p>
                <p className="mt-1 font-semibold text-slate-800">
                  {retention > 0
                    ? `${retention} jours`
                    : "Désactivée"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  0 désactive cette règle. La suppression intervient lors du lancement de la purge.
                </p>
              </div>
            </form>

            {/* PURGE MANUELLE */}
            <form
              action={purger}
              className="rounded-2xl border border-red-100 bg-white p-6 shadow-sm"
            >
              <div className="mb-5 flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-xl text-red-600">
                  ⌫
                </div>

                <div>
                  <h3 className="font-bold text-slate-900">
                    Nettoyage manuel
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Supprimez les conversations devenues anciennes.
                  </p>
                </div>
              </div>

              <label
                htmlFor="jours-purge"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Supprimer les conversations inactives depuis
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  id="jours-purge"
                  name="jours"
                  type="number"
                  min={1}
                  max={3650}
                  required
                  defaultValue={retention > 0 ? retention : 90}
                  className="w-32 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-red-400 focus:bg-white focus:ring-4 focus:ring-red-500/10"
                />

                <BoutonConfirme
                  message="Attention : cette opération supprimera définitivement les conversations concernées. Voulez-vous continuer ?"
                  className="rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-red-700"
                >
                  Purger maintenant
                </BoutonConfirme>
              </div>

              <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4">
                <p className="text-sm font-semibold text-red-800">
                  Attention : action irréversible
                </p>
                <p className="mt-1 text-xs text-red-700">
                  Les conversations supprimées ne pourront pas être récupérées par cette interface.
                </p>
              </div>
            </form>
          </div>
        </section>

        {/* LISTE DES CONVERSATIONS */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Dernières conversations
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Historique des conversations enregistrées.
              </p>
            </div>

            <span className="inline-flex w-fit items-center rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
              {lignes.length} résultat{lignes.length > 1 ? "s" : ""}
            </span>
          </div>

          {lignes.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {lignes.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-col justify-between gap-4 p-5 transition hover:bg-slate-50 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 font-bold text-slate-600">
                      {l.eleve?.charAt(0)?.toUpperCase() || "É"}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">
                        {l.titre || "Conversation sans titre"}
                      </p>

                      <p className="mt-1 text-sm text-slate-600">
                        {l.eleve}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span>{l.nb_messages} message{Number(l.nb_messages) > 1 ? "s" : ""}</span>
                        <span>•</span>
                        <span>Créée le {heure(l.cree)}</span>
                      </div>
                    </div>
                  </div>

                  <form
                    action={supprimerUne}
                    className="flex shrink-0 items-center"
                  >
                    <input
                      type="hidden"
                      name="id"
                      value={l.id}
                    />

                    <BoutonConfirme
                      message="Voulez-vous vraiment supprimer définitivement cette conversation ?"
                      className="rounded-xl border border-red-100 bg-white px-4 py-2 text-sm font-semibold text-red-600 transition hover:border-red-200 hover:bg-red-50"
                    >
                      Supprimer
                    </BoutonConfirme>
                  </form>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl text-slate-400">
                ▤
              </div>

              <h3 className="mt-4 font-bold text-slate-900">
                Aucune conversation
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                Les conversations des élèves apparaîtront ici.
              </p>
            </div>
          )}

          <div className="border-t border-slate-100 bg-slate-50 px-5 py-3">
            <p className="text-xs text-slate-500">
              Les titres et dates sont affichés. Le contenu des échanges reste confidentiel dans cette interface.
            </p>
          </div>
        </section>

      </div>
    </main>
  );
}
