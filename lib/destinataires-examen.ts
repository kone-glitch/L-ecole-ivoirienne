import "server-only";

import { elevesInscrits, venuPourAutreChose, type NiveauSujet } from "@/lib/classe-examens";
import { createAdminClient } from "@/lib/supabase/admin";

export type EleveClasse = { id: string; nom: string; joignable: boolean };

/**
 * Élèves concernés par un examen et adresses réelles : celle de l'élève s'il en a ajouté une, celle de son parent.
 * Un élève venu seulement pour une autre matière n'est pas prévenu.
 */
export async function destinataires(niveau: number, matiere: number, sujet: NiveauSujet): Promise<{ eleves: EleveClasse[]; adresses: string[] } | null> {
  const admin = createAdminClient();
  const inscrits = await elevesInscrits(niveau);
  if (!inscrits) return null;
  const exclus = new Set(inscrits.filter((e) => venuPourAutreChose(e, matiere, sujet)).map((e) => e.eleveId));
  const { data: profils, error } = await admin
    .from("profiles")
    .select("id, full_name, parent_id")
    .eq("role", "student")
    .eq("level_id", niveau)
    .order("full_name")
    .limit(5000);
  if (error) return null;

  const domaine = process.env.STUDENT_EMAIL_DOMAIN?.trim().toLowerCase();
  const emails = new Map<string, string>();
  for (let page = 1; page <= 50; page++) {
    const { data, error: erreur } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (erreur) return null;
    for (const u of data.users) {
      const email = u.email?.toLowerCase();
      // Les comptes élèves sans email portent une adresse technique qui ne reçoit rien.
      if (email && u.email_confirmed_at && !(domaine && email.endsWith(`@${domaine}`))) emails.set(u.id, email);
    }
    if (data.users.length < 1000) break;
  }

  const adresses = new Set<string>();
  const eleves = (profils ?? []).filter((p) => !exclus.has(p.id)).map((p) => {
    const siennes = [emails.get(p.id), p.parent_id ? emails.get(p.parent_id) : undefined].filter((e) => e !== undefined);
    siennes.forEach((e) => adresses.add(e));
    return { id: p.id, nom: p.full_name ?? "Élève", joignable: siennes.length > 0 };
  });
  return { eleves, adresses: [...adresses] };
}
