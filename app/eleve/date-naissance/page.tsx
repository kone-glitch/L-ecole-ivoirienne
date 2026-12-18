import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { conserveRetourEleve, lienDateNaissance } from "@/lib/naissance-eleve";
import { renseignerDateNaissance } from "./actions";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ retour?: string; erreur?: string }> }) {
  const { retour: destination, erreur } = await searchParams;
  const retour = conserveRetourEleve(destination);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: profil, error } = await supabase.from("profiles").select("role,birth_date").eq("id", user.id).maybeSingle();
  if (!error && profil?.role !== "student") redirect(profil?.role === "admin" ? "/admin" : "/parent");
  if (!error && profil?.birth_date != null) redirect(retour);

  const max = new Date();
  max.setUTCFullYear(max.getUTCFullYear() - 4);
  const message = erreur === "date" ? "Vérifie que ta date de naissance est correcte." :
    erreur === "sauvegarde" ? "La date n’a pas pu être enregistrée. Réessaie." : null;
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <section className="space-y-4 rounded-2xl border border-[#E5E5DF] bg-white p-5">
        <h1 className="font-display text-2xl font-bold">Complète ton compte élève</h1>
        <p id="naissance-aide">Indique ta vraie date de naissance pour continuer. Elle n’est pas affichée publiquement. Cette déclaration ne confirme pas automatiquement ton âge.</p>
        {error ? <>
          <p role="alert">Ton compte n’a pas pu être chargé.</p>
          <Link href={lienDateNaissance(retour)} className="student-inline-link">Réessayer</Link>
        </> : <>
          {message ? <p role="alert">{message}</p> : null}
          <form action={renseignerDateNaissance} className="grid gap-4">
            <input type="hidden" name="retour" value={retour} />
            <label className="grid gap-2 font-semibold">
              Date de naissance
              <input type="date" name="birth_date" required autoComplete="bday" aria-describedby="naissance-aide"
                min="1900-01-01" max={max.toISOString().slice(0, 10)} className="rounded-lg border p-3 font-normal" />
            </label>
            <button className="student-button student-button-primary min-h-11" type="submit">Enregistrer et continuer</button>
          </form>
        </>}
      </section>
    </main>
  );
}
