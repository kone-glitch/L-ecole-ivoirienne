"use client";

import { Download, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";

type InviteInstallation = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function InstallerApplication({ placement = "home" }: { placement?: "home" | "student" | "parent" }) {
  const [invite, setInvite] = useState<InviteInstallation | null>(null);
  const [installee, setInstallee] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const navigateur = navigator as Navigator & { standalone?: boolean };
    setInstallee(window.matchMedia("(display-mode: standalone)").matches || Boolean(navigateur.standalone));
    const recevoirInvite = (event: Event) => {
      event.preventDefault();
      setInvite(event as InviteInstallation);
    };
    const installationTerminee = () => {
      setInstallee(true);
      setInvite(null);
    };
    window.addEventListener("beforeinstallprompt", recevoirInvite);
    window.addEventListener("appinstalled", installationTerminee);
    return () => {
      window.removeEventListener("beforeinstallprompt", recevoirInvite);
      window.removeEventListener("appinstalled", installationTerminee);
    };
  }, []);

  const installer = async () => {
    if (!invite) {
      setMessage("Dans Chrome, ouvre le menu ⋮ et choisis « Installer l’application » si l’option est proposée. Ensuite, ouvre L’École Ivoirienne depuis son icône. Un simple raccourci peut garder la barre du navigateur.");
      return;
    }
    await invite.prompt();
    const choix = await invite.userChoice;
    setInvite(null);
    setMessage(choix.outcome === "accepted" ? "L’application est prête sur ton écran d’accueil." : "Installation annulée. Tu peux réessayer quand tu veux.");
  };

  return (
    <section className={`app-install-card app-install-card-${placement}`} aria-labelledby={`installation-${placement}`}>
      <div className="app-install-icon" aria-hidden="true"><Smartphone size={21} /></div>
      <div className="app-install-copy">
        <h2 id={`installation-${placement}`}>L’École Ivoirienne sur ton écran</h2>
        <p>Accède rapidement à tes cours et à ton espace, comme dans une application.</p>
        {message ? <p className="app-install-message" role="status">{message}</p> : null}
      </div>
      <button type="button" className="app-install-button" onClick={installer} disabled={installee}>
        <Download size={17} aria-hidden="true" />
        {installee ? "Application installée" : "Installer l’application"}
      </button>
    </section>
  );
}
