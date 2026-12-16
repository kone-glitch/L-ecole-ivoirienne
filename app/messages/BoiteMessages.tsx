import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell, Mail } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import MarquerLus from "./MarquerLus";
import "./messages.css";

const quand = (d: string) =>
  new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" });

/** Messages de la personne connectée, et d'elle seule : l'identité vient de la session. */
export default async function BoiteMessages() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) redirect("/connexion");
  const admin = createAdminClient();
  // Dépose d'abord les nouveautés : examens, résultats, quiz, récompenses.
  await admin.rpc("messages_non_lus", { p_user: user.id });
  const { data, error } = await admin
    .from("boite_messages")
    .select("id, titre, texte, lien, created_at, lu_le")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const nouveaux = (data ?? []).filter((m) => !m.lu_le);

  return (
    <main className="messages">
      <header>
        <h1>Messages</h1>
        <p>Examens, résultats et annonces de L’École Ivoirienne.</p>
      </header>
      {error ? (
        <p role="alert" className="messages-vide">Les messages n’ont pas pu être chargés. Recharge la page.</p>
      ) : !data?.length ? (
        <p className="messages-vide">Aucun message pour l’instant.</p>
      ) : (
        <ul>
          {data.map((m) => (
            <li key={m.id} className={m.lu_le ? undefined : "est-nouveau"}>
              <span className="messages-icone" aria-hidden="true">{m.lu_le ? <Mail size={18} /> : <Bell size={18} />}</span>
              <div>
                <h2>{m.titre}{m.lu_le ? null : <small>Nouveau</small>}</h2>
                {m.texte ? <p>{m.texte}</p> : null}
                <p className="messages-pied">
                  <time dateTime={m.created_at}>{quand(m.created_at)}</time>
                  {m.lien ? <Link href={m.lien}>Voir</Link> : null}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {nouveaux.length ? <MarquerLus ids={nouveaux.map((m) => m.id)} /> : null}
    </main>
  );
}
