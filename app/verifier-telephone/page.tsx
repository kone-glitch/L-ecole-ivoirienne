import Link from "next/link";
import { redirect } from "next/navigation";
import PageAuth from "../PageAuth";
import { createClient } from "@/lib/supabase/server";
import { normaliserTelephone } from "@/lib/telephone";
import { masquerTelephone, numeroRetenu, smsActif } from "@/lib/sms";
import { confirmerCode, envoyerCode } from "./actions";
import { lireSuite } from "./suite";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

const ERREURS: Record<string, string> = {
  numero: "Écris un numéro ivoirien à 10 chiffres, par exemple 07 00 00 00 00.",
  pris: "Ce numéro est déjà vérifié sur un autre compte. Utilise un autre numéro ou garde ton identifiant pour te connecter.",
  envoi: "Le SMS n’a pas pu être envoyé. Patiente une minute puis réessaie.",
  code: "Ce code est incorrect ou a expiré. Vérifie-le ou demande un nouveau code.",
  indisponible: "La vérification par SMS n’est pas encore disponible.",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ etape?: string; erreur?: string; suite?: string }>;
}) {
  const { etape, erreur, suite: suiteBrute } = await searchParams;
  const suite = lireSuite(suiteBrute);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: profil } = await supabase.from("profiles").select("role, phone").eq("id", user.id).single();
  const espace = profil?.role === "student" ? "/eleve" : "/parent";
  const national = normaliserTelephone(profil?.phone ?? "");
  const dejaVerifie = Boolean(user.phone_confirmed_at) && national && user.phone === `225${national}`;
  const plusTard = suite ?? espace;
  const enAttente = etape === "code" ? await numeroRetenu() : null;

  return (
    <PageAuth
      titre="Vérifie ton numéro"
      intro="Un numéro vérifié te permet de te connecter avec ton téléphone et de retrouver ton compte par SMS si tu oublies ton mot de passe. Tous les réseaux fonctionnent : Orange, MTN et Moov."
      pied={<Link href={plusTard} className="font-bold text-vert-ci underline">Plus tard</Link>}
    >
      <h2 className="font-display text-xl font-bold leading-tight">
        {etape === "code" ? "Entre le code reçu par SMS" : "Recevoir un code par SMS"}
      </h2>
      {erreur && ERREURS[erreur] ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">{ERREURS[erreur]}</p>
      ) : null}

      {smsActif() && dejaVerifie && etape !== "code" ? (
        <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
          Ton numéro {masquerTelephone(national!)} est vérifié. Pour en changer, entre le nouveau numéro ci-dessous.
        </p>
      ) : null}

      {!smsActif() ? (
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          La vérification par SMS arrive bientôt. Tu peux déjà te connecter avec ton numéro et ton mot de passe.
        </p>
      ) : etape === "code" && enAttente ? (
        <>
          <p className="mt-3 text-sm text-slate-700">
            Un code à 6 chiffres a été envoyé au {masquerTelephone(enAttente)}. Il est valable quelques minutes.
          </p>
          <form action={confirmerCode} className="mt-4 flex flex-col gap-4">
            {suite ? <input type="hidden" name="suite" value={suite} /> : null}
            <label className="block text-sm font-bold">
              Code reçu
              <input
                name="code"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                placeholder="123456"
                className={`${CHAMP} text-center text-2xl tracking-[0.4em]`}
              />
            </label>
            <button type="submit" className="btn btn-primaire w-full">Vérifier</button>
          </form>
          <form action={envoyerCode} className="mt-3">
            {suite ? <input type="hidden" name="suite" value={suite} /> : null}
            <input type="hidden" name="phone" value={enAttente} />
            <button type="submit" className="text-sm font-bold text-vert-ci underline">Renvoyer un code</button>
          </form>
        </>
      ) : (
        <form action={envoyerCode} className="mt-4 flex flex-col gap-4">
          {suite ? <input type="hidden" name="suite" value={suite} /> : null}
          <label className="block text-sm font-bold">
            Numéro de téléphone
            <input
              name="phone"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              defaultValue={national ?? ""}
              placeholder="07 00 00 00 00"
              className={CHAMP}
            />
          </label>
          <button type="submit" className="btn btn-primaire w-full">Recevoir le code</button>
        </form>
      )}
    </PageAuth>
  );
}
