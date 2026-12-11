import { requirePrincipalAdmin } from "@/lib/admin-access";
import { getSiteConfig } from "@/lib/site-config";
import EditeurTextes from "./EditeurTextes";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erreur?: string }>;
}) {
  await requirePrincipalAdmin();
  const { ok, erreur } = await searchParams;
  const { copy } = await getSiteConfig();

  return (
    <main className="site-settings-page">
      <header className="site-settings-header">
        <p className="site-settings-eyebrow">RÉSERVÉ À L’ADMINISTRATEUR PRINCIPAL</p>
        <h1>Textes du site</h1>
        <p>Modifie les textes de l’accueil. Les cours et contenus pédagogiques publiés restent inchangés.</p>
      </header>
      {ok ? <p className="site-settings-success" role="status">{ok}</p> : null}
      {erreur ? <p className="site-settings-error" role="alert">{erreur}</p> : null}
      <section className="site-settings-panel">
        <EditeurTextes initial={copy} />
      </section>
    </main>
  );
}
