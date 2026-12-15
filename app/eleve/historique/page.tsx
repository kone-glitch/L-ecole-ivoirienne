import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ArrowLeft, ArrowRight, Download, MessageSquare, Trash2 } from "lucide-react";
import BoutonConfirme from "../../BoutonConfirme";
import { supprimerConversation, supprimerToutes } from "./actions";

const heure = (d: string) =>
  new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string }>;
}) {
  const { ok } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent");

  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const { data: limites } = await supabase
    .from("tier_limits")
    .select("can_download")
    .eq("tier", offre ?? "gratuit")
    .single();
  const peutTelecharger = Boolean(limites?.can_download);

  const { data: conversations } = await supabase
    .from("conversations")
    .select("id, title, created_at")
    .eq("student_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const { data: reglage } = await createAdminClient()
    .from("app_settings")
    .select("value")
    .eq("key", "conversation_retention_days")
    .maybeSingle();
  const jours = reglage?.value ?? 0;

  return (
    <main className="student-history-page mx-auto max-w-2xl px-6 py-10">
      <header className="student-page-header">
        <div>
          <span className="student-page-eyebrow">Ton espace</span>
          <h1 className="text-2xl font-bold">Mes conversations</h1>
          <p>Retrouve tes échanges avec le tuteur et reprends là où tu t’étais arrêté.</p>
        </div>
        <Link href="/eleve" className="student-button student-button-secondary student-back-link">
          <ArrowLeft size={16} aria-hidden="true" /> Retour
        </Link>
      </header>

      {jours > 0 && (
        <p className="mb-4 text-sm text-slate-600">
          Tes conversations sont supprimées automatiquement après {jours} jours sans activité.
          {peutTelecharger
            ? "Pour en garder une, utilise le bouton « Télécharger » : elle sera enregistrée sur ton appareil."
            : "Le téléchargement pour les garder est inclus dans les offres Standard et Premium."}
        </p>
      )}
      {ok && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      {conversations && conversations.length > 0 ? (
        <>
          <ul className="student-history-list">
            {conversations.map((c) => (
              <li key={c.id} className="student-history-row">
                <Link href={`/eleve/tuteur?c=${c.id}`} className="student-history-open">
                  <span className="student-history-open-icon"><MessageSquare size={18} aria-hidden="true" /></span>
                  <span className="student-history-copy">
                    <strong>{c.title ?? "Conversation"}</strong>
                    <small>{heure(c.created_at)}</small>
                  </span>
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                {peutTelecharger && (
                  <a
                    href={`/eleve/tuteur/telecharger?c=${encodeURIComponent(c.id)}`}
                    download
                    className="student-button student-button-secondary student-history-download"
                    aria-label={`Télécharger la conversation ${c.title ?? ""}`}
                  >
                    <Download size={15} aria-hidden="true" /> Télécharger
                  </a>
                )}
                <form action={supprimerConversation}>
                  <input type="hidden" name="id" value={c.id} />
                  <BoutonConfirme
                    message="Supprimer cette conversation ? Cette action est définitive."
                    className="student-button student-button-danger"
                  >
                    <Trash2 size={15} aria-hidden="true" /> Supprimer
                  </BoutonConfirme>
                </form>
              </li>
            ))}
          </ul>
          <form action={supprimerToutes}>
            <BoutonConfirme
              message="Supprimer TOUTES tes conversations ? Cette action est définitive."
              className="student-button student-button-danger student-delete-all"
            >
              <Trash2 size={16} aria-hidden="true" /> Tout supprimer
            </BoutonConfirme>
          </form>
        </>
      ) : (
        <div className="student-empty-state student-history-empty">
          <MessageSquare size={24} aria-hidden="true" />
          <p>Tu n’as pas encore de conversation. Pose une question au tuteur pour commencer.</p>
          <Link href="/eleve/tuteur" className="student-button student-button-primary">
            Commencer une conversation <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      )}
    </main>
  );
}
