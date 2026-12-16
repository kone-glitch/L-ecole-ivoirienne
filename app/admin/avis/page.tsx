import Link from "next/link";
import { Check, Eye, EyeOff, Inbox, Star } from "lucide-react";
import { requireAdminPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import BoutonConfirme from "../../BoutonConfirme";
import { basculerAffichageAvis, changerEtatAvis, supprimerAvis } from "./actions";

type Avis = {
  id: string;
  rating: number | null;
  message: string | null;
  display_name: string | null;
  email: string | null;
  status: "new" | "read";
  created_at: string;
};

function dateEtHeure(valeur: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(valeur));
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ filtre?: string; ok?: string; erreur?: string }>;
}) {
  const { filtre, ok, erreur } = await searchParams;
  const adminAccess = await requireAdminPermission("reviews:manage");

  const { data, error } = await createAdminClient()
    .from("site_reviews")
    .select("id, rating, message, display_name, email, status, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const tous = (data ?? []) as Avis[];
  const nonLus = tous.filter((avis) => avis.status === "new").length;
  const { data: reglageAffichage } = await createAdminClient()
    .from("app_settings")
    .select("value")
    .eq("key", "site_reviews_dashboard_visible")
    .maybeSingle();
  const affichageActif =
    reglageAffichage?.value !== false && reglageAffichage?.value !== "false";
  const avis = filtre === "lus"
    ? tous.filter((avis) => avis.status === "read")
    : filtre === "non-lus"
      ? tous.filter((avis) => avis.status === "new")
      : tous;

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="admin-eyebrow">RETOURS DES VISITEURS</p>
          <h1 className="mt-2 font-display text-3xl font-bold">Avis reçus</h1>
          <p className="mt-2 text-sm text-slate-600">
            Les messages restent privés et ne sont pas publiés sur le site.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {adminAccess.isPrincipal ? <form action={basculerAffichageAvis}>
            <input type="hidden" name="visible" value={affichageActif ? "false" : "true"} />
            <button className={"btn " + (affichageActif ? "btn-verre" : "btn-primaire")}>
              {affichageActif ? <><EyeOff size={16} /> Masquer dans les espaces</> : <><Eye size={16} /> Afficher dans les espaces</>}
            </button>
          </form> : null}
          <span className="puce puce-gris">{nonLus} non lu{nonLus === 1 ? "" : "s"}</span>
        </div>
      </header>

      {ok && <p className="mb-4 rounded-xl bg-emerald-50 p-3 text-emerald-800" role="status">{ok}</p>}
      {erreur && <p className="mb-4 rounded-xl bg-red-50 p-3 text-red-800" role="alert">{erreur}</p>}

      {error ? (
        <section className="verre-fort p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold">Réception des avis à configurer</h2>
          <p className="mt-2 text-sm text-slate-600">
            La table d’avis n’est pas encore disponible dans Supabase. Applique le script SQL fourni avec cette fonctionnalité, puis recharge cette page.
          </p>
        </section>
      ) : (
        <>
          <nav className="mb-5 flex flex-wrap gap-2" aria-label="Filtrer les avis">
            <Link
              href="/admin/avis"
              className={"btn " + (!filtre || filtre === "tous" ? "btn-primaire" : "btn-verre")}
            >
              Tous ({tous.length})
            </Link>
            <Link
              href="/admin/avis?filtre=non-lus"
              className={"btn " + (filtre === "non-lus" ? "btn-primaire" : "btn-verre")}
            >
              Non lus ({nonLus})
            </Link>
            <Link
              href="/admin/avis?filtre=lus"
              className={"btn " + (filtre === "lus" ? "btn-primaire" : "btn-verre")}
            >
              Lus ({tous.length - nonLus})
            </Link>
          </nav>

          {avis.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {avis.map((item) => (
                <li
                  key={item.id}
                  className="verre-fort flex flex-col gap-4 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">
                        {item.display_name?.trim() || "Visiteur anonyme"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.email ? (
                          <a href={"mailto:" + item.email} className="underline">
                            {item.email}
                          </a>
                        ) : "Aucun email fourni"}
                        {" · "}{dateEtHeure(item.created_at)}
                      </p>
                    </div>
                    <span
                      className="inline-flex items-center gap-1 text-amber-600"
                      aria-label={item.rating ? item.rating + " étoiles sur 5" : "Sans note"}
                    >
                      {Array.from({ length: 5 }, (_, index) => (
                        <Star
                          key={index}
                          size={17}
                          fill={index < (item.rating ?? 0) ? "currentColor" : "none"}
                          aria-hidden="true"
                        />
                      ))}
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">
                    {item.message ?? "Sans commentaire."}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className={"puce " + (item.status === "new" ? "puce-orange" : "puce-vert")}>
                      {item.status === "new" ? "Nouveau" : "Lu"}
                    </span>

                    <div className="flex flex-wrap gap-2">
                      <form action={changerEtatAvis}>
                        <input type="hidden" name="id" value={item.id} />
                        <input
                          type="hidden"
                          name="status"
                          value={item.status === "new" ? "read" : "new"}
                        />
                        <button className="btn btn-verre">
                          {item.status === "new" ? (
                            <><Check size={16} /> Marquer comme lu</>
                          ) : (
                            <><Inbox size={16} /> Marquer non lu</>
                          )}
                        </button>
                      </form>
                      <form action={supprimerAvis}>
                        <input type="hidden" name="id" value={item.id} />
                        <BoutonConfirme
                          message="Supprimer définitivement cet avis ?"
                          className="btn border border-red-200 bg-red-50 text-red-700"
                        >
                          Supprimer
                        </BoutonConfirme>
                      </form>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <section className="verre-fort flex flex-col items-center p-10 text-center">
              <Inbox size={34} className="text-slate-400" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-bold">Aucun avis dans cette liste</h2>
              <p className="mt-1 text-sm text-slate-600">
                Les nouveaux avis envoyés depuis le site apparaîtront ici.
              </p>
            </section>
          )}
        </>
      )}
    </main>
  );
}
