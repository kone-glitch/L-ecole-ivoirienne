import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export default function PageAuth({
  titre,
  intro,
  pied,
  children,
}: {
  titre: string;
  intro: string;
  pied?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-4 sm:px-6">
      <header className="verre-nav flex items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/logo.png" alt="École Ivoirienne" width={320} height={160} priority className="h-12 w-auto" />
          <span className="hidden font-display text-lg font-bold sm:block">École Ivoirienne</span>
        </Link>
        <Link href="/" className="btn btn-verre">Retour à l'accueil</Link>
      </header>

      <main className="grid flex-1 items-center gap-10 py-10 md:grid-cols-2 md:gap-16">
        <div>
          <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">{titre}</h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-slate-700">{intro}</p>
        </div>
        <div className="verre-fort w-full max-w-md justify-self-center p-6 md:justify-self-end">
          {children}
          {pied ? (
            <div className="mt-6 border-t border-slate-200 pt-4 text-sm leading-relaxed text-slate-700">{pied}</div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
