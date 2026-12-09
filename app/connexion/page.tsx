import Link from "next/link";
import PageAuth from "../PageAuth";
import { seConnecter } from "./actions";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string }>;
}) {
  const { erreur } = await searchParams;
  return (
    <PageAuth
      titre="Content de te revoir"
      intro="Connecte-toi pour retrouver ton tuteur, tes cours et ton suivi. Les élèves entrent avec leur identifiant, les parents avec leur email."
      pied={
        <>
          Pas encore de compte ?{" "}
          <Link href="/inscription-eleve" className="font-bold text-vert-ci underline">Créer un compte élève</Link>{" "}
          ou{" "}
          <Link href="/inscription" className="font-bold text-vert-ci underline">un compte parent</Link>.
        </>
      }
    >
      <h2 className="font-display text-xl font-bold leading-tight">Connexion</h2>
      {erreur ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p>
      ) : null}
      <form action={seConnecter} className="mt-4 flex flex-col gap-4">
        <label className="block text-sm font-bold">
          Email (parent) ou identifiant (élève)
          <input name="identifiant" required autoComplete="username" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Mot de passe
          <input name="password" type="password" required autoComplete="current-password" className={CHAMP} />
        </label>
        <button className="btn btn-primaire w-full">Se connecter</button>
      </form>
    </PageAuth>
  );
}
