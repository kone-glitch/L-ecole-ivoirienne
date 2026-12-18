import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { seDeconnecter } from "./actions";
import NavApp from "./NavApp";
import NavMobile from "./NavMobile";
import NavEleve from "./eleve/NavEleve";
import InstallerApplication from "./InstallerApplication";

export default async function CoqueApp({
  liens,
  accueil,
  variant = "parent",
  children,
}: {
  liens: { href: string; nom: string }[];
  accueil: string;
  variant?: "parent" | "eleve";
  children: ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let prenom = "";
  let conversationsRecentes: { id: number | string; title: string | null; created_at: string }[] = [];
  if (user) {
    const { data: moi } = await supabase.from("profiles").select("full_name").eq("id", user.id).single();
    prenom = (moi?.full_name ?? "").split(" ")[0];
    if (variant === "eleve") {
      const { data } = await supabase
        .from("conversations")
        .select("id, title, created_at")
        .eq("student_id", user.id)
        .order("created_at", { ascending: false })
        .limit(12);
      conversationsRecentes = (data ?? []) as typeof conversationsRecentes;
    }
  }

  if (variant === "eleve") {
    return (
      <div className="student-app lei-app">
        <NavEleve liens={liens} nom={prenom} conversations={conversationsRecentes} />
        <div className="student-workspace">
          {children}
        </div>
        {user ? <NavMobile espace="eleve" /> : null}
      </div>
    );
  }

  return (
    <div className="parent-app lei-app mx-auto max-w-6xl px-3 pb-12 pt-3 sm:px-5">
      {user ? (
        <header className="parent-app-header verre-nav mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3 print:hidden">
          <Link href={accueil} className="flex items-center gap-3">
            <Image src="/logo-ecole.png" alt="L’École Ivoirienne" width={245} height={256} priority className="h-11 w-auto" />
            <span className="hidden font-display text-lg font-bold lg:block">L’École Ivoirienne</span>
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
      {user ? <InstallerApplication placement="parent" /> : null}
      {children}
      {user ? <NavMobile espace="parent" /> : null}
    </div>
  );
}
