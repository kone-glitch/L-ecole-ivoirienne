"use client";

import { Download, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { estModeApplication, MODES_APPLICATION } from "@/lib/mode-application";
import "./installation-mode.css";

type InviteInstallation = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function useModeApplication() {
  const [application, setApplication] = useState(false);
  useEffect(() => {
    const navigateur = navigator as Navigator & { standalone?: boolean };
    const media = typeof window.matchMedia === "function" ? window.matchMedia.bind(window) : undefined;
    const listes = media ? MODES_APPLICATION.map((mode) => media(`(display-mode: ${mode})`)) : [];
    const actualiser = () => setApplication(estModeApplication(media, navigateur.standalone));
    actualiser();
    for (const liste of listes) {
      if (liste.addEventListener) liste.addEventListener("change", actualiser);
      else liste.addListener?.(actualiser);
    }
    window.addEventListener("pageshow", actualiser);
    return () => {
      for (const liste of listes) {
        if (liste.removeEventListener) liste.removeEventListener("change", actualiser);
        else liste.removeListener?.(actualiser);
      }
      window.removeEventListener("pageshow", actualiser);
    };
  }, []);
  return application;
}

export function LienInstallationAccueil() {
  const application = useModeApplication();
  if (application) return null;
  return <a className="lei-public-textlink" href="#installation-home" data-lei-install-browser>
    <Smartphone size={18} aria-hidden="true" /> Installer l’application sur mon téléphone
  </a>;
}

export default function InstallerApplication({ placement = "home" }: { placement?: "home" | "student" | "parent" }) {
  const [invite, setInvite] = useState<InviteInstallation | null>(null);
  const application = useModeApplication();
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (application) return;
    const recevoirInvite = (event: Event) => {
      event.preventDefault();
      setInvite(event as InviteInstallation);
    };
    const installationTerminee = () => {
      setInvite(null);
      setMessage("L’application est prête sur ton écran d’accueil.");
    };
    window.addEventListener("beforeinstallprompt", recevoirInvite);
    window.addEventListener("appinstalled", installationTerminee);
    return () => {
      window.removeEventListener("beforeinstallprompt", recevoirInvite);
      window.removeEventListener("appinstalled", installationTerminee);
    };
  }, [application]);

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

  if (application) return null;

  return (
    <section className={`app-install-card app-install-card-${placement}`} id={`installation-${placement}`} aria-labelledby={`titre-installation-${placement}`} data-lei-install-browser>
      <div className="app-install-icon" aria-hidden="true"><Smartphone size={21} /></div>
      <div className="app-install-copy">
        <h2 id={`titre-installation-${placement}`}>L’École Ivoirienne sur ton écran</h2>
        <p>Accède rapidement à tes cours et à ton espace, comme dans une application.</p>
        {message ? <p className="app-install-message" role="status">{message}</p> : null}
      </div>
      <button type="button" className="app-install-button" onClick={installer}>
        <Download size={17} aria-hidden="true" />
        Installer l’application
      </button>
    </section>
  );
}
