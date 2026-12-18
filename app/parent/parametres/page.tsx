import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, KeyRound, Mail, ShieldCheck, Smartphone } from "lucide-react";
import AvatarProfil from "../../AvatarProfil";
import { smsActif } from "@/lib/sms";
import { createClient } from "@/lib/supabase/server";
import { changerEmailParent, changerMotDePasseParent } from "./actions";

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
  if (profil?.role !== "parent") redirect(profil?.role === "student" ? "/eleve" : "/connexion");

  return (
    <main className="parent-history-page mx-auto max-w-2xl px-6 py-10">
      <header className="parent-page-heading">
        <div>
          <Link href="/parent" className="parent-button parent-button-secondary">
            <ArrowLeft size={16} aria-hidden="true" /> Retour à mon espace
          </Link>
          <AvatarProfil nom={profil.full_name} espace="parent" />
        </div>
      </header>

      {smsActif() ? (
        <section className="parent-form-card mb-6" aria-labelledby="telephone-title">
          <div className="parent-form-heading">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><Smartphone size={19} aria-hidden="true" /></span>
            <div>
              <h2 id="telephone-title">Numéro de téléphone</h2>
              <p>
                {user.phone_confirmed_at
                  ? "Ton numéro est vérifié : tu peux te connecter avec et récupérer ton compte par SMS."
                  : "Vérifie ton numéro pour te connecter avec et récupérer ton compte par SMS."}
              </p>
            </div>
          </div>
          <Link href="/verifier-telephone?suite=%2Fparent" className="parent-button parent-button-primary mt-3 self-start">
            {user.phone_confirmed_at ? "Changer de numéro" : "Vérifier mon numéro"}
          </Link>
        </section>
      ) : null}

      <section className="parent-form-card mb-6" aria-labelledby="parent-email-title">
        <div className="parent-form-heading">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Mail size={19} aria-hidden="true" />
          </span>
          <div>
            <h2 id="parent-email-title">Adresse email du compte</h2>
            <p>Adresse actuelle : <strong>{user.email ?? "Aucune adresse configurée"}</strong></p>
          </div>
        </div>

        {erreur === "email" ? (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            Impossible de modifier l’adresse. Vérifie-la et réessaie.
          </p>
        ) : null}
        {erreur === "email-mot-de-passe" ? (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            Le mot de passe actuel est incorrect. L’adresse n’a pas été modifiée.
          </p>
        ) : null}
        {erreur === "trop-essais-email" ? (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            Trop d’essais. Par sécurité, patiente un quart d’heure avant de réessayer.
          </p>
        ) : null}
        {erreur === "identique" ? (
          <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            Cette adresse est déjà celle de ton compte.
          </p>
        ) : null}
        {etat === "confirmation" ? (
          <p role="status" className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            Ouvre le lien de confirmation envoyé à la nouvelle adresse pour terminer le changement.
          </p>
        ) : null}
        {etat === "confirme" ? (
          <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            Ton adresse email a été modifiée.
          </p>
        ) : null}

        <form action={changerEmailParent} className="grid gap-4">
          <label>
            Nouvelle adresse email
            <input name="email" type="email" required maxLength={254} autoComplete="email" />
          </label>
          <label>
            Mot de passe actuel
            <input name="current_password" type="password" required maxLength={200} autoComplete="current-password" />
          </label>
          <button type="submit" className="parent-button parent-button-primary justify-self-start">
            <Mail size={16} aria-hidden="true" /> Envoyer le lien de confirmation
          </button>
        </form>
      </section>

      <section className="parent-form-card" aria-labelledby="parent-password-title">
        <div className="parent-form-heading">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <KeyRound size={19} aria-hidden="true" />
          </span>
          <div>
            <h2 id="parent-password-title">Changer le mot de passe</h2>
            <p>Confirme ton mot de passe actuel avant d’en choisir un nouveau.</p>
          </div>
        </div>

        {erreur === "mot-de-passe-actuel" ? (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            Le mot de passe actuel est incorrect.
          </p>
        ) : null}
        {erreur === "trop-essais" ? (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            Trop d’essais. Par sécurité, patiente un quart d’heure avant de réessayer.
          </p>
        ) : null}
        {erreur === "confirmation" ? (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            Les deux nouveaux mots de passe ne correspondent pas.
          </p>
        ) : null}
        {erreur === "mot-de-passe" ? (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            Le changement a échoué. Le nouveau mot de passe doit contenir de 8 à 72 caractères.
          </p>
        ) : null}
        {etat === "mot-de-passe" ? (
          <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            Ton mot de passe a été modifié.
          </p>
        ) : null}

        <form action={changerMotDePasseParent} className="grid gap-4">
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
          <button type="submit" className="parent-button parent-button-primary justify-self-start">
            <KeyRound size={16} aria-hidden="true" /> Enregistrer le nouveau mot de passe
          </button>
        </form>

        <div className="mt-6 border-t border-slate-200 pt-5">
          <p className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
            <ShieldCheck size={16} aria-hidden="true" /> Mot de passe oublié ?
          </p>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Reçois un lien de réinitialisation sur l’adresse email associée à ton compte parent.
          </p>
          <Link href="/mot-de-passe-oublie" className="mt-3 inline-flex items-center gap-2 font-bold text-slate-800 underline underline-offset-4">
            <Mail size={16} aria-hidden="true" /> Réinitialiser par email
          </Link>
        </div>
      </section>
    </main>
  );
}
