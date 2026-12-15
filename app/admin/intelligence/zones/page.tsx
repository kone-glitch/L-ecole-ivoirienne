import Link from "next/link";
import { ArrowLeft, Building2, Compass, GraduationCap, Trophy } from "lucide-react";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import "../intelligence.css";

export const dynamic = "force-dynamic";

type Agent = { id: string; name: string; role_title: string; department: string; for_students: boolean; color: string; enabled: boolean };
type Zones = {
  matieres: { nom: string; agent: string; lecons: number; classes: number }[];
  sans_matiere: number;
  concours: { nom: string; agent: string; publie: boolean; verifie: boolean; matieres: number; lecons: number }[];
};

export default async function Page() {
  await requirePrincipalAdmin();
  const admin = createAdminClient();
  const [carte, liste] = await Promise.all([
    admin.rpc("lei_zones"),
    admin.from("ai_agents").select("id, name, role_title, department, for_students, color, enabled").order("position"),
  ]);
  const zones = carte.data as Zones | null;
  const agents = (liste.data ?? []) as Agent[];

  const agent = (id: string) => {
    const a = agents.find((x) => x.id === id);
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: a?.color }} aria-hidden="true" />
        <strong>{a?.name ?? id}</strong>
        <span className={`lei-etat ${a?.enabled ? "is-actif" : ""}`}>{a?.enabled ? "Actif" : "Pas encore actif"}</span>
      </span>
    );
  };
  const ligne = (id: string, lieu: string, detail: string, cle = lieu) => (
    <li key={cle} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-slate-200 py-3 last:border-0">
      <div className="min-w-0">
        <p className="font-semibold">{lieu}</p>
        <p className="tdb-carte-aide">{detail}</p>
      </div>
      {agent(id)}
    </li>
  );
  const nombre = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

  return (
    <div className="tdb">
      <div className="tdb-entete">
        <div>
          <p className="admin-eyebrow">LEI INTELLIGENCE</p>
          <h2>Qui fait quoi</h2>
          <p>L’endroit où se trouve l’élève désigne l’agent et ses cours. Personne ne choisit son agent.</p>
        </div>
      </div>
      <Link href="/admin/intelligence" className="inline-flex items-center gap-2 self-start text-sm font-semibold underline">
        <ArrowLeft size={16} aria-hidden="true" /> Retour à LEI Intelligence
      </Link>

      {carte.error || liste.error || !zones ? (
        <p className="tdb-vide">La répartition n’est pas encore installée ou ne répond pas.</p>
      ) : (
        <>
          <section className="tdb-panneau">
            <h3><GraduationCap size={18} aria-hidden="true" /> École</h3>
            <p className="tdb-vide">
              Cours de la classe de l’élève seulement. ATHENA est responsable ; le spécialiste d’une matière répond si
              l’abonnement de l’élève l’ouvre. Aucun cours de concours n’entre ici. Tant qu’ATHENA n’est
              pas active, le tuteur actuel du site répond avec les mêmes cours.
            </p>
            <ul>
              {ligne("athena", "Toutes les matières de la classe", zones.sans_matiere ? `${nombre(zones.sans_matiere, "fiche")} sans matière précise` : "Tutrice principale")}
              {zones.matieres.map((m) =>
                ligne(m.agent, m.nom, m.lecons ? `${nombre(m.lecons, "fiche")} pour ${nombre(m.classes, "classe")}` : "Aucune fiche pour le moment"),
              )}
            </ul>
            <Link href="/admin/special" className="self-start font-semibold underline">Changer l’agent d’une matière</Link>
          </section>

          <section className="tdb-panneau">
            <h3><Trophy size={18} aria-hidden="true" /> Concours</h3>
            <p className="tdb-vide">
              Chaque concours a son tuteur et ses propres cours. Le candidat n’y accède qu’après avoir rejoint le concours.
            </p>
            <ul>
              {ligne("victor", "Orientation entre les concours", "Présente les concours, puis passe la main au tuteur attribué")}
              {zones.concours.map((c) =>
                ligne(
                  c.agent,
                  c.nom,
                  [
                    c.lecons ? `${c.lecons} cours` : "Aucun cours",
                    c.matieres ? nombre(c.matieres, "matière") : "aucune matière ajoutée",
                    c.verifie ? "source officielle vérifiée" : "source officielle à vérifier",
                    ...(c.publie ? [] : ["non publié"]),
                  ].join(" · "),
                ),
              )}
            </ul>
            <Link href="/admin/concours" className="self-start font-semibold underline">Gérer les concours</Link>
          </section>

          <section className="tdb-panneau">
            <h3><Compass size={18} aria-hidden="true" /> Autres services aux élèves</h3>
            <p className="tdb-vide">Ces agents n’ont encore ni espace ni cours. Ils ne répondent à personne.</p>
            <ul>{["orion", "nova"].map((id) => ligne(id, agents.find((a) => a.id === id)?.role_title ?? id, "À construire", id))}</ul>
          </section>

          <section className="tdb-panneau">
            <h3><Building2 size={18} aria-hidden="true" /> Direction et administration</h3>
            <p className="tdb-vide">
              Réservés à l’administrateur principal, par les missions. Ils ne parlent jamais aux élèves et n’utilisent pas les cours.
            </p>
            <ul>{agents.filter((a) => !a.for_students).map((a) => ligne(a.id, a.role_title, a.department === "direction" ? "Direction" : "Administration", a.id))}</ul>
          </section>
        </>
      )}
    </div>
  );
}
