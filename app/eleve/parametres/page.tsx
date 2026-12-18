import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, KeyRound, Mail, ShieldCheck, Smartphone } from "lucide-react";
import AvatarProfil from "../../AvatarProfil";
import { smsActif } from "@/lib/sms";
import { createClient } from "@/lib/supabase/server";
import { changerEmailRecuperation, changerMotDePasse } from "./actions";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; etat?: string }>;
}) {
  const { erreur, etat } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role, phone, full_name")
    .eq("id", user.id)
    .maybeSingle();
  if (profil?.role !== "student") redirect("/parent");

  const domaineInterne = process.env.STUDENT_EMAIL_DOMAIN?.trim().toLowerCase();
  const emailInterne = Boolean(
    domaineInterne && user.email?.toLowerCase().endsWith(`@${domaineInterne}`),
  );

  return (
    <main className="student-settings-page">
      <header className="student-library-page-heading">
        <Link href="/eleve" className="student-inline-link">
          <ArrowLeft size={16} aria-hidden="true" /> Retour à mon espace
        </Link>
        <AvatarProfil nom={profil.full_name} espace="eleve" />
        <p>Ajoute une adresse email pour récupérer ton compte si tu oublies ton mot de passe.</p>
      </header>

      {smsActif() ? (
        <section className="student-settings-card" aria-labelledby="telephone-title">
          <div className="student-question-heading">
            <span className="student-question-icon"><Smartphone size={19} aria-hidden="true" /></span>
            <div>
              <h2 id="telephone-title">Numéro de téléphone</h2>
              <p>
                {user.phone_confirmed_at
                  ? "Ton numéro est vérifié : tu peux te connecter avec et récupérer ton compte par SMS."
                  : "Vérifie ton numéro pour te connecter avec et récupérer ton compte par SMS."}
              </p>
            </div>
          </div>
          <Link href="/verifier-telephone?suite=%2Feleve" className="student-button student-button-primary mt-3 self-start">
            {user.phone_confirmed_at ? "Changer de numéro" : "Vérifier mon numéro"}
          </Link>
        </section>
      ) : null}

      <section className="student-settings-card" aria-labelledby="student-email-title">
        <div className="student-question-heading">
          <span className="student-question-icon"><Mail size={19} aria-hidden="true" /></span>
          <div>
            <h2 id="student-email-title">Adresse email de récupération</h2>
            <p>Ton identifiant élève reste inchangé.</p>
          </div>
        </div>

        <p>Adresse actuelle</p>
        <span className="student-email-current">
          {emailInterne ? "Aucune adresse email de récupération" : user.email ?? "Aucune adresse email configurée"}
        </span>

        {erreur === "email" ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
            Nous n’avons pas pu modifier l’adresse. Vérifie qu’elle est valide et réessaie.
          </p>
        ) : null}
        {erreur === "email-mot-de-passe" ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
            Le mot de passe actuel est incorrect. L’adresse n’a pas été modifiée.
          </p>
        ) : null}
        {erreur === "trop-essais-email" ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
            Trop d’essais. Par sécurité, patiente un quart d’heure avant de réessayer.
          </p>
        ) : null}
        {erreur === "identique" ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
            Cette adresse est déjà associée à ton compte.
          </p>
        ) : null}
        {etat === "confirmation" ? (
          <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
            Les emails de confirmation ont été envoyés. Ouvre les liens reçus pour activer cette adresse.
          </p>
        ) : null}
        {etat === "confirme" ? (
          <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
            Ton adresse email est confirmée. Tu peux maintenant l’utiliser pour récupérer ton mot de passe.
          </p>
        ) : null}

        <form action={changerEmailRecuperation} className="student-settings-form">
          <label>
            {emailInterne ? "Ton adresse email" : "Nouvelle adresse email"}
            <input name="email" type="email" required maxLength={254} autoComplete="email" />
          </label>
          <label>
            Mot de passe actuel
            <input name="current_password" type="password" required maxLength={200} autoComplete="current-password" />
          </label>
          <button type="submit" className="student-button student-button-primary">
            <Mail size={16} aria-hidden="true" /> Envoyer le lien de confirmation
          </button>
        </form>

        <p className="student-settings-help">
          <ShieldCheck size={15} aria-hidden="true" /> Le changement n’est actif qu’après confirmation. Garde ton identifiant habituel pour te connecter, ou utilise cette adresse email.
        </p>
      </section>

      <section className="student-settings-card student-password-settings" aria-labelledby="student-password-title">
        <div className="student-question-heading">
          <span className="student-question-icon"><KeyRound size={19} aria-hidden="true" /></span>
          <div>
            <h2 id="student-password-title">Changer le mot de passe</h2>
            <p>Confirme ton mot de passe actuel avant d’en choisir un nouveau.</p>
          </div>
        </div>

        {erreur === "mot-de-passe-actuel" ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
            Le mot de passe actuel est incorrect.
          </p>
        ) : null}
        {erreur === "trop-essais" ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
            Trop d’essais. Par sécurité, patiente un quart d’heure avant de réessayer.
          </p>
        ) : null}
        {erreur === "confirmation" ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
            Les deux nouveaux mots de passe ne correspondent pas.
          </p>
        ) : null}
        {erreur === "mot-de-passe" ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
            Le changement a échoué. Vérifie que le nouveau mot de passe contient 8 à 72 caractères et réessaie.
          </p>
        ) : null}
        {etat === "mot-de-passe" ? (
          <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
            Ton mot de passe a été modifié.
          </p>
        ) : null}

        <form action={changerMotDePasse} className="student-settings-form">
          <label>
            Mot de passe actuel
            <input name="current_password" type="password" required autoComplete="current-password" />
          </label>
          <label>
            Nouveau mot de passe (8 caractères minimum)
            <input name="new_password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" />
          </label>
          <label>
            Confirmer le nouveau mot de passe
            <input name="confirmation" type="password" required minLength={8} maxLength={72} autoComplete="new-password" />
          </label>
          <button type="submit" className="student-button student-button-primary">
            <KeyRound size={16} aria-hidden="true" /> Enregistrer le nouveau mot de passe
          </button>
        </form>
      </section>
    </main>
  );
}
