import Link from "next/link";

export default function Page() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center px-6 py-12">
      <p className="puce puce-rouge">Accès limité</p>
      <h1 className="mt-4 font-display text-3xl font-bold">Cette page n’est pas accessible à ce compte.</h1>
      <p className="mt-3 text-slate-600">Si tu penses qu’il s’agit d’une erreur, contacte l’équipe de L’École Ivoirienne.</p>
      <Link className="btn btn-primaire mt-6" href="/">Retour à l’accueil</Link>
    </main>
  );
}
