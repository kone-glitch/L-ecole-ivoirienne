import { redirect } from "next/navigation";
import { seDeconnecter } from "@/app/actions";
import PageAuth from "@/app/PageAuth";
import { codeManquant } from "@/lib/double-verification";
import { createClient } from "@/lib/supabase/server";
import { verifierCode } from "./actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const { erreur } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: { session } } = await supabase.auth.getSession();
  if (!codeManquant(user.factors, session?.access_token)) redirect("/admin");

  return (
    <PageAuth titre="Encore une étape" intro="Ce compte est protégé par un code donné par ton téléphone.">
      <h2 className="font-display text-xl font-bold leading-tight">Code de sécurité</h2>
      {erreur ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          {erreur === "essais"
            ? "Trop d’essais. Patiente 15 minutes avant de recommencer."
            : "Ce code n’est pas bon. Attends le code suivant dans l’application, puis réessaie."}
        </p>
      ) : null}
      <form action={verifierCode} className="mt-4 flex flex-col gap-4">
        <label className="block text-sm font-bold">
          Les 6 chiffres affichés dans ton application
          <input name="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" className="mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 text-center text-2xl font-bold tracking-widest" />
        </label>
        <button className="btn btn-primaire w-full">Valider</button>
      </form>
      <form action={seDeconnecter} className="mt-4 text-center text-sm">
        <button className="font-bold text-vert-ci underline">Se déconnecter</button>
      </form>
    </PageAuth>
  );
}
