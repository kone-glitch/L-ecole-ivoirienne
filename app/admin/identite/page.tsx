import { requirePrincipalAdmin } from "@/lib/admin-access";
import { getSiteConfig } from "@/lib/site-config";
import ApercuIdentite from "./ApercuIdentite";
import ThemeSelector from "./ThemeSelector";
import { siteTheme } from "@/lib/site-themes";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erreur?: string }>;
}) {
  await requirePrincipalAdmin();
  const { ok, erreur } = await searchParams;
  const config = await getSiteConfig();
  const palette = siteTheme(config.activeTheme);

  return (
    <main className="site-settings-page">
      <header className="site-settings-header">
        <p className="site-settings-eyebrow">RÉSERVÉ À L’ADMINISTRATEUR PRINCIPAL</p>
        <h1>Apparence et identité visuelle</h1>
        <p>Choisis le thème du site, puis ajuste au besoin sa couleur complémentaire.</p>
      </header>
      {ok ? <p className="site-settings-success" role="status">{ok}</p> : null}
      {erreur ? <p className="site-settings-error" role="alert">{erreur}</p> : null}
      <section className="site-settings-panel">
        <ThemeSelector activeTheme={config.activeTheme} />
      </section>
      <section className="site-settings-panel">
        <ApercuIdentite
          primaryInitiale={palette.primary}
          primaryThemeLabel={palette.label}
          secondaryInitiale={config.secondaryColor}
          secondaryPersonnalisee={Boolean(config.secondaryColorOverride)}
        />
      </section>
    </main>
  );
}
