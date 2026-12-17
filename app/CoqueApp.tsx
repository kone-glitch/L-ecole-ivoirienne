import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { matieresSpeciales } from "@/lib/classe-examens";
import { NOMS_OFFRES } from "@/lib/abonnements-affichage";
import { questionsParJour } from "@/lib/questions-jour";
import { seDeconnecter } from "./actions";
import BarreRetour from "./BarreRetour";
import NavApp from "./NavApp";
import "./messages/messages.css";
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
  let nomComplet = "";
  let offreEleve = "gratuit";
  let special = false;
  let quotaUtilise = 0;
  let quotaLimite: number | null = null;
  let conversationsRecentes: { id: number | string; title: string | null; created_at: string }[] = [];
  let nonLus = 0;
  if (user) {
    const [{ data: moi }, { data: nombre }] = await Promise.all([
      supabase.from("profiles").select("full_name").eq("id", user.id).single(),
      createAdminClient().rpc("messages_non_lus", { p_user: user.id }),
    ]);
    nonLus = Number(nombre) || 0;
    nomComplet = moi?.full_name ?? "";
    prenom = nomComplet.split(" ")[0];
    if (variant === "eleve") {
      const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
      if (typeof offre === "string" && offre in NOMS_OFFRES) offreEleve = offre;
      special = offreEleve === "gratuit" && (await matieresSpeciales(user.id)).toutes.length > 0;

      const { data } = await supabase
        .from("conversations")
        .select("id, title, created_at")
        .eq("student_id", user.id)
        .order("created_at", { ascending: false })
        .limit(12);
      conversationsRecentes = (data ?? []) as typeof conversationsRecentes;

      quotaLimite = await questionsParJour(user.id);
      const { data: usage } = await supabase
        .from("usage_daily")
        .select("ai_questions")
        .eq("student_id", user.id)
        .eq("day", new Date().toISOString().slice(0, 10))
        .maybeSingle();
      quotaUtilise = Number(usage?.ai_questions) || 0;
    }
  }

  if (variant === "eleve") {
    return (
      <div className="student-app">
        <NavEleve
          nonLus={nonLus}
          liens={liens}
          nom={nomComplet}
          conversations={conversationsRecentes}
          quota={{ utilisees: quotaUtilise, limite: quotaLimite }}
        />
        <div className="student-workspace">
          <header className="student-workspace-topbar">
            <div className="student-topbar-leading">
              <Link href={accueil} className="student-workspace-brand" aria-label="Accueil L’École Ivoirienne">
                <Image
                  src="/logo-ecole.png"
                  alt="L’École Ivoirienne"
                  width={245}
                  height={256}
                  priority
                  className="student-workspace-brand-logo"
                />
                <span className="student-workspace-brand-name">L’École Ivoirienne</span>
              </Link>
              <BarreRetour accueil={accueil} />
            </div>
            <Link
              href={special ? "/eleve/special" : "/eleve/offres"}
              className="student-plan-pill"
              aria-label={`Abonnement actuel : ${special ? "LEI Spécial" : (NOMS_OFFRES[offreEleve] ?? "Gratuit")}. Voir les abonnements.`}
            >
              <span>Abonnement</span>
              <strong>{special ? "Spécial" : (NOMS_OFFRES[offreEleve] ?? "Gratuit")}</strong>
            </Link>
          </header>
          <InstallerApplication placement="student" />
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="parent-app mx-auto max-w-6xl px-3 pb-12 pt-3 sm:px-5">
      {user ? (
        <header className="parent-app-header verre-nav mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3 print:hidden">
          <Link href={accueil} className="flex items-center gap-3">
            <Image src="/logo-ecole.png" alt="L’École Ivoirienne" width={245} height={256} priority className="h-11 w-auto" />
            <span className="hidden font-display text-lg font-bold lg:block">L’École Ivoirienne</span>
          </Link>
          <NavApp liens={liens} nonLus={nonLus} />
          <div className="flex items-center gap-3 text-sm">
            <span className="parent-profile-avatar" role="img" aria-label={`Avatar de ${prenom || "la personne connectée"}`}>
              <Image src="/avatars/parent.svg" alt="" width={96} height={96} />
            </span>
            {prenom ? <span className="hidden font-semibold text-slate-700 sm:inline">{prenom}</span> : null}
            <form action={seDeconnecter}>
              <button className="btn btn-verre">Déconnexion</button>
            </form>
          </div>
        </header>
      ) : null}
      {user ? <InstallerApplication placement="parent" /> : null}
      <div className="mb-4"><BarreRetour accueil={accueil} /></div>
      {children}
    </div>
  );
}

