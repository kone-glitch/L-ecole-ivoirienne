import { requirePrincipalAdmin } from "@/lib/admin-access";
import { ADMIN_PERMISSION_OPTIONS } from "@/lib/admin-permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { enregistrerAccesAdmin } from "./actions";

type Profil = { id: string; full_name: string | null; role: string; phone: string | null };
type Membre = { user_id: string; permissions: string[]; active: boolean };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erreur?: string }>;
}) {
  await requirePrincipalAdmin();
  const { ok, erreur } = await searchParams;
  const admin = createAdminClient();
  const [{ data: profils }, { data: membres }, { data: controle }] = await Promise.all([
    admin.from("profiles").select("id, full_name, role, phone").order("full_name").limit(1000),
    admin.from("admin_members").select("user_id, permissions, active").order("created_at"),
    admin.from("platform_admin_control").select("primary_admin_id").eq("singleton", true).single(),
  ]);

  const comptes = (profils ?? []) as Profil[];
  const secondaires = (membres ?? []) as Membre[];
  const candidats = comptes.filter((profil) => profil.role === "parent" || profil.role === "student");

  return (
    <main className="site-settings-page">
      <header className="site-settings-header">
        <p className="site-settings-eyebrow">RÉSERVÉ À L’ADMINISTRATEUR PRINCIPAL</p>
        <h1>Accès administrateurs</h1>
        <p>Accorde uniquement les tâches nécessaires. L’administrateur principal ne peut pas être rétrogradé depuis cette page.</p>
      </header>
      {ok ? <p className="site-settings-success" role="status">{ok}</p> : null}
      {erreur ? <p className="site-settings-error" role="alert">{erreur}</p> : null}

      <section className="site-settings-panel">
        <div className="security-principal-banner">
          <span>Administrateur principal</span>
          <code>{controle?.primary_admin_id}</code>
        </div>
        <h2>Ajouter ou mettre à jour un administrateur secondaire</h2>
        <p className="site-settings-muted">Le compte doit déjà exister. Son rôle précédent sera conservé et restauré si ses accès sont retirés.</p>
        <form action={enregistrerAccesAdmin} className="security-access-form">
          <label className="site-copy-field">
            <span>Compte</span>
            <select name="user_id" required defaultValue="">
              <option value="" disabled>Choisir un compte parent ou élève</option>
              {candidats.map((profil) => (
                <option key={profil.id} value={profil.id}>
                  {(profil.full_name || "Sans nom") + " · " + (profil.role === "student" ? "Élève" : "Parent") + " · " + profil.id}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="security-permission-list">
            <legend>Autorisations à accorder</legend>
            {ADMIN_PERMISSION_OPTIONS.map((permission) => (
              <label key={permission.id}>
                <input type="checkbox" name="permission" value={permission.id} />
                <span>{permission.label}</span>
              </label>
            ))}
          </fieldset>
          <button className="btn btn-brand-primary" type="submit">Enregistrer les autorisations</button>
        </form>
      </section>

      <section className="site-settings-panel">
        <h2>Administrateurs secondaires ({secondaires.length})</h2>
        {secondaires.length ? (
          <ul className="security-member-list">
            {secondaires.map((membre) => {
              const profil = comptes.find((item) => item.id === membre.user_id);
              return (
                <li key={membre.user_id}>
                  <div>
                    <strong>{profil?.full_name || "Compte sans nom"}</strong>
                    <p>{membre.user_id} · {membre.active ? "Actif" : "Désactivé"}</p>
                  </div>
                  <div className="security-member-actions">
                    <form action={enregistrerAccesAdmin} className="security-member-permissions">
                      <input type="hidden" name="user_id" value={membre.user_id} />
                      <fieldset className="security-permission-list">
                        <legend>Autorisations</legend>
                        {ADMIN_PERMISSION_OPTIONS.map((permission) => (
                          <label key={permission.id}>
                            <input
                              type="checkbox"
                              name="permission"
                              value={permission.id}
                              defaultChecked={membre.permissions.includes(permission.id)}
                            />
                            <span>{permission.label}</span>
                          </label>
                        ))}
                      </fieldset>
                      <button className="btn btn-brand-primary" type="submit">Enregistrer les autorisations</button>
                    </form>
                    <form action={enregistrerAccesAdmin}>
                      <input type="hidden" name="user_id" value={membre.user_id} />
                      <input type="hidden" name="revoke" value="true" />
                      <button className="btn btn-danger-soft" type="submit">Retirer ses accès</button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="site-settings-muted">Aucun administrateur secondaire pour le moment.</p>
        )}
      </section>
    </main>
  );
}
