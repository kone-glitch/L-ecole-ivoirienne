import { getAdminContext } from "@/lib/admin-access";
import Activation from "./Activation";
import { desactiver } from "./actions";

const ERREURS: Record<string, string> = {
  code: "Ce code n’est pas bon. Attends le code suivant dans l’application, puis réessaie.",
  essais: "Trop d’essais. Patiente 15 minutes avant de recommencer.",
  retrait: "Le retrait n’a pas marché. La protection est toujours active.",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const acces = await getAdminContext();
  const { ok, erreur } = await searchParams;
  return (
    <main className="site-settings-page">
      <header className="site-settings-header">
        <p className="site-settings-eyebrow">TON COMPTE ADMINISTRATEUR</p>
        <h1>Double vérification</h1>
        <p>Après ton mot de passe, le site demande un code donné par ton téléphone. Un mot de passe volé ne suffit plus pour entrer.</p>
      </header>
      {ok === "active" ? <p className="site-settings-success" role="status">C’est activé. Le code sera demandé à ta prochaine connexion.</p> : null}
      {ok === "retire" ? <p className="site-settings-success" role="status">Double vérification retirée. Active-la vite sur ton nouveau téléphone.</p> : null}
      {erreur ? <p className="site-settings-error" role="alert">{ERREURS[erreur] ?? ERREURS.code}</p> : null}
      <section className="site-settings-panel">
        {acces.doubleVerification ? (
          <>
            <h2>✓ Activée</h2>
            <p>Pour changer de téléphone, retire d’abord la protection avec un code de l’ancien, puis active-la sur le nouveau.</p>
            <form action={desactiver} className="mt-4 flex flex-col gap-3">
              <label className="block font-bold">
                Code actuel à 6 chiffres
                <input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="mt-1 w-full max-w-xs rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-normal" />
              </label>
              <div><button className="btn btn-danger-soft">Retirer la protection</button></div>
            </form>
          </>
        ) : (
          <>
            <h2>Activer en 2 minutes</h2>
            <Activation />
          </>
        )}
      </section>
    </main>
  );
}
