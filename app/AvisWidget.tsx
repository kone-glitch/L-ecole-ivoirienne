"use client";

import { useEffect, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { MessageSquareText, Star, X } from "lucide-react";

type Envoi = "repos" | "envoi" | "ok" | "erreur";

export default function AvisWidget() {
  const pathname = usePathname();
  const [ouvert, setOuvert] = useState(false);
  const [note, setNote] = useState(0);
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [siteWeb, setSiteWeb] = useState("");
  const [envoi, setEnvoi] = useState<Envoi>("repos");
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!ouvert) return;

    function fermerAvecEchap(evenement: KeyboardEvent) {
      if (evenement.key === "Escape") setOuvert(false);
    }

    window.addEventListener("keydown", fermerAvecEchap);
    return () => window.removeEventListener("keydown", fermerAvecEchap);
  }, [ouvert]);

  // Les étoiles affichées dans les pages ouvrent cette fenêtre avec leur note.
  useEffect(() => {
    const ouvrirAvecNote = (e: Event) => ouvrir(Number((e as CustomEvent).detail) || 0);
    window.addEventListener("avis:ouvrir", ouvrirAvecNote);
    return () => window.removeEventListener("avis:ouvrir", ouvrirAvecNote);
  }, []);

  if (pathname?.startsWith("/admin") || pathname === "/design") return null;

  function ouvrir(etoiles = 0) {
    setNote(etoiles);
    setNom("");
    setEmail("");
    setMessage("");
    setSiteWeb("");
    setErreur("");
    setEnvoi("repos");
    setOuvert(true);
  }

  async function envoyer(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    if (!note && !message.trim()) {
      setErreur("Donne une note ou écris un commentaire.");
      return;
    }

    setErreur("");
    setEnvoi("envoi");

    try {
      const reponse = await fetch("/api/avis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: note || null,
          display_name: nom,
          email,
          message,
          website: siteWeb,
        }),
      });

      const resultat = (await reponse.json()) as { error?: string };
      if (!reponse.ok) {
        throw new Error(resultat.error || "L’envoi de ton avis a échoué.");
      }

      setEnvoi("ok");
    } catch (cause) {
      setEnvoi("erreur");
      setErreur(
        cause instanceof Error
          ? cause.message
          : "Impossible d’envoyer ton avis pour le moment.",
      );
    }
  }

  return (
    <>
      <button
        type="button"
        className="avis-floating-button"
        onClick={() => ouvrir()}
      >
        <MessageSquareText size={18} aria-hidden="true" />
        <span>Donner un avis</span>
      </button>

      {ouvert && (
        <div
          className="avis-overlay"
          onMouseDown={(evenement) => {
            if (evenement.target === evenement.currentTarget) {
              setOuvert(false);
            }
          }}
        >
          <section
            className="avis-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="avis-title"
          >
            <header className="avis-dialog-header">
              <div>
                <p className="avis-eyebrow">TON AVIS COMPTE</p>
                <h2 id="avis-title">Comment se passe ton expérience ?</h2>
                <p>Ton message sera envoyé à l’équipe de l’administration.</p>
              </div>
              <button
                type="button"
                className="avis-close-button"
                onClick={() => setOuvert(false)}
                aria-label="Fermer"
              >
                <X size={19} />
              </button>
            </header>

            {envoi === "ok" ? (
              <div className="avis-success" role="status">
                <div className="avis-success-icon">
                  <MessageSquareText size={24} />
                </div>
                <h3>Merci pour ton avis !</h3>
                <p>Il a bien été transmis à l’équipe.</p>
                <button
                  type="button"
                  className="avis-submit-button"
                  onClick={() => setOuvert(false)}
                >
                  Terminer
                </button>
              </div>
            ) : (
              <form className="avis-form" onSubmit={envoyer}>
                <fieldset className="avis-rating">
                  <legend>Ta note <small>Facultatif</small></legend>
                  <div className="avis-stars">
                    {[1, 2, 3, 4, 5].map((valeur) => (
                      <button
                        key={valeur}
                        type="button"
                        className={
                          "avis-star-button" +
                          (valeur <= note ? " is-selected" : "")
                        }
                        onClick={() => setNote(valeur === note ? 0 : valeur)}
                        aria-label={"Donner " + valeur + " étoile" + (valeur > 1 ? "s" : "")}
                        aria-pressed={note === valeur}
                      >
                        <Star size={28} fill={valeur <= note ? "currentColor" : "none"} />
                      </button>
                    ))}
                  </div>
                </fieldset>

                <label className="avis-field">
                  <span>Ton commentaire <small>Facultatif</small></span>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={2000}
                    rows={5}
                    placeholder="Dis-nous ce qui t’a plu ou ce que nous pouvons améliorer."
                  />
                  <small>2 000 caractères au maximum.</small>
                </label>

                <div className="avis-optional-fields">
                  <label className="avis-field">
                    <span>Ton nom <small>Facultatif</small></span>
                    <input
                      value={nom}
                      onChange={(e) => setNom(e.target.value)}
                      maxLength={80}
                      autoComplete="name"
                      placeholder="Nom ou prénom"
                    />
                  </label>
                  <label className="avis-field">
                    <span>Ton email <small>Facultatif</small></span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={254}
                      autoComplete="email"
                      placeholder="Pour te répondre si besoin"
                    />
                  </label>
                </div>

                <label className="avis-honeypot" aria-hidden="true">
                  Site web
                  <input
                    value={siteWeb}
                    onChange={(e) => setSiteWeb(e.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                  />
                </label>

                {erreur && <p className="avis-error" role="alert">{erreur}</p>}

                <footer className="avis-form-footer">
                  <p>Ton commentaire reste privé. Ta note compte dans la moyenne affichée sur le site.</p>
                  <button
                    type="submit"
                    className="avis-submit-button"
                    disabled={envoi === "envoi"}
                  >
                    {envoi === "envoi" ? "Envoi en cours…" : "Envoyer mon avis"}
                  </button>
                </footer>
              </form>
            )}
          </section>
        </div>
      )}
    </>
  );
}
