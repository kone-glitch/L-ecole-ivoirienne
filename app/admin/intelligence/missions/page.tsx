import Link from "next/link";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import Mission from "./Mission";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function Page({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  await requirePrincipalAdmin();
  const { agent } = await searchParams;
  const admin = createAdminClient();
  const [agents, controle] = await Promise.all([
    admin.from("ai_agents").select("id, name, role_title, description").eq("for_students", false).eq("enabled", true).order("position"),
    admin.from("ai_budget_control").select("paid_enabled").maybeSingle(),
  ]);
  const liste = agents.data ?? [];
  const bloque = !process.env.OPENROUTER_API_KEY
    ? "La clé du service IA n’est pas encore ajoutée sur le serveur : les agents ne peuvent pas répondre."
    : !controle.data?.paid_enabled
      ? "Les requêtes payantes sont arrêtées : autorise-les dans LEI Intelligence."
      : null;

  return (
    <div className="tdb">
      <div className="tdb-entete">
        <div>
          <p className="admin-eyebrow">LEI INTELLIGENCE</p>
          <h2>Confier une mission</h2>
          <p>Les agents préparent des brouillons et des analyses. Ils n’envoient, ne publient et ne modifient rien.</p>
        </div>
        <Link href="/admin/intelligence" className="rounded-lg border px-4 py-2 font-semibold">Retour aux agents</Link>
      </div>
      {bloque && <p role="status" className="rounded bg-amber-50 p-3 text-amber-900">{bloque}</p>}
      {agents.error ? (
        <p className="tdb-vide">Les agents ne répondent pas pour le moment.</p>
      ) : liste.length === 0 ? (
        <p className="tdb-vide">Aucun agent interne n’est actif.</p>
      ) : (
        <Mission agents={liste} choisi={liste.some((a) => a.id === agent) ? agent! : liste[0].id} />
      )}
      <p className="tdb-vide">
        N’écris ni nom d’élève, ni numéro, ni mot de passe. Les agents ne voient pas les données du site : colle les
        chiffres ou le texte officiel à utiliser. La conversation disparaît quand tu quittes la page.
      </p>
    </div>
  );
}
