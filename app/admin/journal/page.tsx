import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";

type Log = {
  id: string;
  actor_id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  result: "success" | "failure";
  details: Record<string, unknown>;
  created_at: string;
};

const date = (value: string) => new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
}).format(new Date(value));

export default async function Page() {
  await requirePrincipalAdmin();
  const admin = createAdminClient();
  const [{ data: rawLogs }, { data: profils }] = await Promise.all([
    admin.from("admin_audit_logs")
      .select("id, actor_id, action, resource_type, resource_id, result, details, created_at")
      .order("created_at", { ascending: false })
      .limit(300),
    admin.from("profiles").select("id, full_name").limit(1000),
  ]);
  const logs = (rawLogs ?? []) as Log[];
  const nomDe = (id: string) => profils?.find((profil) => profil.id === id)?.full_name || id;

  return (
    <main className="site-settings-page">
      <header className="site-settings-header">
        <p className="site-settings-eyebrow">CONSULTATION SEULE</p>
        <h1>Journal de sécurité</h1>
        <p>Les traces sont ajoutées par le serveur et ne peuvent pas être modifiées depuis l’application.</p>
      </header>
      <section className="site-settings-panel">
        <h2>Dernières opérations ({logs.length})</h2>
        {logs.length ? (
          <ol className="audit-log-list">
            {logs.map((log) => (
              <li key={log.id}>
                <div className="audit-log-meta">
                  <strong>{log.action}</strong>
                  <span className={log.result === "success" ? "audit-success" : "audit-failure"}>
                    {log.result === "success" ? "Réussi" : "Échec"}
                  </span>
                </div>
                <p>{nomDe(log.actor_id)} · {log.resource_type}{log.resource_id ? ` · ${log.resource_id}` : ""}</p>
                <time dateTime={log.created_at}>{date(log.created_at)}</time>
              </li>
            ))}
          </ol>
        ) : <p className="site-settings-muted">Aucune opération enregistrée.</p>}
      </section>
    </main>
  );
}
