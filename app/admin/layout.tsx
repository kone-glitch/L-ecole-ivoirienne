import Link from "next/link";
import { Home, House, ShieldCheck, LogOut } from "lucide-react";
import { getAdminContext } from "@/lib/admin-access";
import { seDeconnecter } from "../actions";
import BarreRetour from "../BarreRetour";
import NavAdmin from "./NavAdmin";
import ApparenceAdmin from "./ApparenceAdmin";
import "./admin.css";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const acces = await getAdminContext();

  return (
    <div className="admin-shell">
      <NavAdmin permissions={acces.permissions} isPrincipal={acces.isPrincipal}>
        <Link href="/" className="admin-footer-link" title="Accueil du site">
          <House size={18} aria-hidden="true" />
          <span className="admin-nav-label">Accueil du site</span>
        </Link>
        <Link href="/parent" className="admin-footer-link" title="Mon espace">
          <Home size={18} aria-hidden="true" />
          <span className="admin-nav-label">Mon espace</span>
        </Link>
        <form action={seDeconnecter}>
          <button className="admin-footer-link" title="Déconnexion">
            <LogOut size={18} aria-hidden="true" />
            <span className="admin-nav-label">Déconnexion</span>
          </button>
        </form>
      </NavAdmin>

      <div className="admin-main-wrap">
        <header className="admin-topbar">
          <div className="admin-topbar-heading">
            <p className="admin-eyebrow">ESPACE DE GESTION</p>
            <h1>Administration</h1>
            <p>La plateforme éducative L’École Ivoirienne</p>
          </div>
          <div className="admin-topbar-actions">
            {acces.isPrincipal ? <ApparenceAdmin /> : null}
            <div className="admin-session-badge">
            <ShieldCheck size={18} aria-hidden="true" />
            <span>Session sécurisée</span>
            </div>
          </div>
        </header>

        <div className="mb-4"><BarreRetour accueil="/admin" /></div>
        {acces.doubleVerification ? null : (
          <p className="site-settings-error" role="status">
            Ton compte est protégé par un mot de passe seulement.{" "}
            <Link href="/admin/double-verification" className="font-bold underline">Activer la double vérification</Link>
          </p>
        )}
        <div className="admin-zone">{children}</div>
      </div>
    </div>
  );
}

