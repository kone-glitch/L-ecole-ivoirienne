import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center">
      <p className="mb-3 text-sm font-bold uppercase tracking-[0.16em] text-emerald-700">Erreur 404</p>
      <h1 className="font-display text-3xl font-bold text-slate-900">Cette page est introuvable</h1>
      <p className="mt-3 max-w-md text-slate-600">
        Le lien est peut-être incorrect ou cette page n’est plus disponible.
      </p>
      <Link href="/" className="btn btn-primaire mt-7">
        Retour à l’accueil
      </Link>
    </main>
  );
}
