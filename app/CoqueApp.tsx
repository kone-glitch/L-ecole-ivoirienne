import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { seDeconnecter } from "./actions";
import NavApp from "./NavApp";

export default async function CoqueApp({
  liens,
  accueil,
  children,
}: {
  liens: { href: string; nom: string }[];
  accueil: string;
  children: ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let prenom = "";
  if (user) {
    const { data: moi } = await supabase.from("profiles").select("full_name").eq("id", user.id).single();
    prenom = (moi?.full_name ?? "").split(" ")[0];
  }

  return (
    <div className="mx-auto max-w-6xl px-3 pb-12 pt-3 sm:px-5">
      {user ? (
        <header className="verre-nav mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3 print:hidden">
          <Link href={accueil} className="flex items-center gap-3">
            <Image src="/logo.png" alt="École Ivoirienne" width={320} height={160} priority className="h-10 w-auto" />
            <span className="hidden font-display text-lg font-bold lg:block">École Ivoirienne</span>
          </Link>
          <NavApp liens={liens} />
          <div className="flex items-center gap-3 text-sm">
            {prenom ? <span className="hidden font-semibold text-slate-700 sm:inline">{prenom}</span> : null}
            <form action={seDeconnecter}>
              <button className="btn btn-verre">Déconnexion</button>
            </form>
          </div>
        </header>
      ) : null}
      {children}
    </div>
  );
}
