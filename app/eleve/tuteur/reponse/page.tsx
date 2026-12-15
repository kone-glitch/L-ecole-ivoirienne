import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isPrimaryAdminUser } from "@/lib/admin-access";
import Contenu from "../Contenu";
import ImpressionAuto from "../ImpressionAuto";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  const { m } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const { data: lim } = await supabase
    .from("tier_limits")
    .select("can_download")
    .eq("tier", offre ?? "gratuit")
    .single();

  const estAdminPrincipal = moi?.role === "admin" && await isPrimaryAdminUser(user.id);
  if (!estAdminPrincipal && !lim?.can_download) {
    return (
      <main className="student-answer-page mx-auto max-w-2xl px-6 py-10">
        <p className="rounded bg-orange-50 p-4 text-orange-800">
          Le téléchargement des réponses est disponible avec l'offre Standard ou Premium.
        </p>
        <a href="/eleve/tuteur" className="mt-4 inline-block text-emerald-700 underline">Retour au tuteur</a>
      </main>
    );
  }

  // La sécurité de la base ne renvoie que les messages de l'élève (ou de ses enfants pour un parent)
  const identifiantMessage = (m ?? "").slice(0, 128);
  const { data: message } = await supabase
    .from("messages")
    .select("content, role, created_at, conversation_id")
    .eq("id", identifiantMessage)
    .maybeSingle();
  if (!message || message.role !== "assistant") {
    return (
      <main className="student-answer-page mx-auto max-w-2xl px-6 py-10">
        <p className="text-slate-700">Réponse introuvable.</p>
        <a href="/eleve/tuteur" className="mt-4 inline-block text-emerald-700 underline">Retour au tuteur</a>
      </main>
    );
  }

  const { data: conversation } = await supabase
    .from("conversations")
    .select("student_id")
    .eq("id", message.conversation_id)
    .maybeSingle();
  let autorise = conversation?.student_id === user.id;
  if (!autorise && moi?.role === "parent" && conversation?.student_id) {
    const { data: enfantLie } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", conversation.student_id)
      .eq("parent_id", user.id)
      .eq("role", "student")
      .maybeSingle();
    autorise = Boolean(enfantLie);
  }
  if (!estAdminPrincipal && !autorise) {
    return (
      <main className="student-answer-page mx-auto max-w-2xl px-6 py-10">
        <p className="text-slate-700">Réponse introuvable.</p>
        <a href="/eleve/tuteur" className="mt-4 inline-block text-emerald-700 underline">Retour au tuteur</a>
      </main>
    );
  }

  const { data: question } = await supabase
    .from("messages")
    .select("content")
    .eq("conversation_id", message.conversation_id)
    .eq("role", "user")
    .lt("created_at", message.created_at)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const jour = new Date(message.created_at).toLocaleDateString("fr-FR", {
    day: "numeric", month: "long", year: "numeric",
  });

  return (
    <main className="student-answer-page mx-auto max-w-2xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <a href="/eleve/tuteur" className="text-sm text-slate-600 underline">← Retour au tuteur</a>
        <ImpressionAuto />
      </div>
      <p className="mb-1 text-sm font-semibold text-emerald-700">L’École Ivoirienne · Réponse du tuteur · {jour}</p>
      {question && (
        <p className="mb-4 rounded bg-slate-50 p-3 text-sm text-slate-700">
          <strong>Question :</strong> {question.content}
        </p>
      )}
      <article className="whitespace-pre-wrap leading-relaxed">
        <Contenu texte={message.content} />
      </article>
      <p className="mt-6 text-xs text-slate-500 print:block">
        l'ecole ivoirienne le meilleur endroit pour apprendre a votre rythme ; en cas de doute contacter nous sur whatsapp 0554793915
      </p>
    </main>
  );
}


