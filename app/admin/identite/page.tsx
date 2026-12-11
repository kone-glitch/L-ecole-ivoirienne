import { requirePrincipalAdmin } from "@/lib/admin-access";
import { getSiteConfig } from "@/lib/site-config";
import ApercuIdentite from "./ApercuIdentite";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erreur?: string }>;
}) {
  await requirePrincipalAdmin();
  const { ok, erreur } = await searchParams;
  const config = await getSiteConfig();

  return (
    <main className="site-settings-page">
      <header className="site-settings-header">
        <p className="site-settings-eyebrow">RÉSERVÉ À L’ADMINISTRATEUR PRINCIPAL</p>
        <h1>Identité visuelle</h1>
        <p>Définis les deux couleurs de marque. L’aperçu se met à jour avant l’enregistrement.</p>
      </header>
      {ok ? <p className="site-settings-success" role="status">{ok}</p> : null}
      {erreur ? <p className="site-settings-error" role="alert">{erreur}</p> : null}
      <section className="site-settings-panel">
        <ApercuIdentite
          secondaryInitiale={config.secondaryColor}
        />
      </section>
    </main>
  );
}
