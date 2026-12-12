import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { enregistrerCitation, supprimerCitation } from "./actions";

type Citation = {
  id: string;
  citation: string;
  attribution: string | null;
  is_active: boolean;
  display_order: number;
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erreur?: string }>;
}) {
  await requirePrincipalAdmin();
  const { ok, erreur } = await searchParams;
  const { data, error } = await createAdminClient()
    .from("site_citations")
    .select("id, citation, attribution, is_active, display_order")
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });
  const citations = (data ?? []) as Citation[];

  return (
    <main className="site-settings-page">
      <header className="site-settings-header">
        <p className="site-settings-eyebrow">RÉSERVÉ À L’ADMINISTRATEUR PRINCIPAL</p>
        <h1>Citations de la page d’accueil</h1>
        <p>Ajoute les citations que tu souhaites afficher. Décoche une citation pour la masquer sans la supprimer.</p>
      </header>

      {ok ? <p className="site-settings-success" role="status">{ok}</p> : null}
      {erreur ? <p className="site-settings-error" role="alert">{erreur}</p> : null}
      {error ? (
        <p className="site-settings-error" role="alert">
          La liste des citations n’est pas disponible ({error.code}). Applique la migration Supabase de l’identité visuelle avant de les gérer.
        </p>
      ) : null}

      {!error ? (
        <section className="site-settings-panel">
          <h2>Ajouter une citation</h2>
          <form action={enregistrerCitation} className="admin-citation-row">
            <input type="hidden" name="id" value="" />
            <div className="admin-citation-fields">
              <label className="site-copy-field">
                <span>Citation</span>
                <textarea name="citation" required maxLength={350} rows={3} placeholder="Écris la citation à afficher." />
              </label>
              <label className="site-copy-field">
                <span>Source ou auteur (facultatif)</span>
                <input name="attribution" maxLength={120} />
              </label>
              <label className="site-copy-field">
                <span>Ordre d’affichage</span>
                <input name="display_order" type="number" defaultValue={0} min={-1000000} max={1000000} />
              </label>
            </div>
            <label className="admin-citation-active">
              <input type="checkbox" name="is_active" />
              Afficher sur la page d’accueil
            </label>
            <div className="admin-citation-actions">
              <span className="site-settings-muted">Les formules et symboles pédagogiques restent intégrés au design et ne sont pas éditables ici.</span>
              <button className="btn btn-brand-primary" type="submit">Ajouter la citation</button>
            </div>
          </form>
        </section>
      ) : null}

      {!error ? (
        <section className="site-settings-panel">
          <h2>Citations enregistrées ({citations.length})</h2>
          {citations.length ? (
            <ul className="admin-citation-list">
              {citations.map((citation) => (
                <li className="admin-citation-row" key={citation.id}>
                  <form action={enregistrerCitation}>
                    <input type="hidden" name="id" value={citation.id} />
                    <div className="admin-citation-fields">
                      <label className="site-copy-field">
                        <span>Citation</span>
                        <textarea name="citation" required maxLength={350} rows={3} defaultValue={citation.citation} />
                      </label>
                      <label className="site-copy-field">
                        <span>Source ou auteur</span>
                        <input name="attribution" maxLength={120} defaultValue={citation.attribution ?? ""} />
                      </label>
                      <label className="site-copy-field">
                        <span>Ordre d’affichage</span>
                        <input name="display_order" type="number" defaultValue={citation.display_order} min={-1000000} max={1000000} />
                      </label>
                    </div>
                    <div className="admin-citation-actions">
                      <label className="admin-citation-active">
                        <input type="checkbox" name="is_active" defaultChecked={citation.is_active} />
                        Afficher sur l’accueil
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button className="btn btn-brand-primary" type="submit">Enregistrer</button>
                        <button className="btn btn-danger-soft" type="submit" formAction={supprimerCitation} formNoValidate>Supprimer</button>
                      </div>
                    </div>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="site-settings-muted">Aucune citation enregistrée.</p>
          )}
        </section>
      ) : null}
    </main>
  );
}
