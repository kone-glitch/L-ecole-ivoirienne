import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, GraduationCap, ShieldCheck } from "lucide-react";
import { listerConcours } from "@/lib/concours";
import { nomPrepa, slugValide } from "@/lib/concours/regles";
import { createClient } from "@/lib/supabase/server";
import { lireCode } from "@/lib/parrainage";
import PageAuth from "../PageAuth";
import { CaseConditions } from "../LiensLegaux";
import { inscrireCandidat } from "./actions";

export const metadata: Metadata = { title: "Préparer mon concours | L’École Ivoirienne", robots: { index: false } };

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";
const ATOUTS = [
  { icone: GraduationCap, texte: "Un tuteur spécialisé, attribué automatiquement quand ta préparation ouvre" },
  { icone: CalendarDays, texte: "Un planning adapté à tes disponibilités" },
  { icone: ShieldCheck, texte: "Des informations affichées avec leur source officielle" },
];

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; concours?: string; ref?: string }> }) {
  const { erreur, concours, ref } = await searchParams;
  const choisi = slugValide(concours) ? concours : "";
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Un compte existant ajoute simplement un parcours.
  if (user) redirect(`/candidat?concours=${choisi}`);
  const liste = (await listerConcours()) ?? [];
  const disponibles = liste.filter((c) => c.disponible);
  const verrouillees = liste.filter((c) => !c.disponible);

  return (
    <PageAuth
      titre="Prépare ton concours"
      intro="Crée ton compte gratuit. Une préparation disponible s’ouvre tout de suite ; pour les autres, tu es averti dans ton espace."
      surtitre="Formation et préparation · Côte d’Ivoire"
      atouts={ATOUTS}
      pied={<>Déjà un compte élève ou parent ? <Link href="/connexion?retour=/candidat" className="font-bold text-vert-ci underline">Connecte-toi</Link> : inutile d’en créer un autre.</>}
    >
      <h2 className="font-display text-xl font-bold leading-tight">Compte candidat</h2>
      {erreur ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p> : null}
      <form action={inscrireCandidat} className="mt-4 flex flex-col gap-4">
        <label className="block text-sm font-bold">Préparation souhaitée
          <select name="concours" required defaultValue={liste.some((c) => c.slug === choisi) ? choisi : ""} className={CHAMP}>
            <option value="" disabled>Choisir</option>
            {disponibles.length > 0 && <optgroup label="Disponibles">{disponibles.map((c) => <option key={c.id} value={c.slug}>{nomPrepa(c)}</option>)}</optgroup>}
            {verrouillees.length > 0 && <optgroup label="Non disponibles pour le moment">{verrouillees.map((c) => <option key={c.id} value={c.slug}>{nomPrepa(c)}</option>)}</optgroup>}
          </select>
        </label>
        <label className="block text-sm font-bold">Nom et prénom<input name="full_name" required autoComplete="name" className={CHAMP} /></label>
        <label className="block text-sm font-bold">
          Date de naissance
          <input name="birth_date" type="date" required autoComplete="bday" className={CHAMP} />
          <span className="mt-1 block text-xs font-normal text-slate-600">Elle reste protégée côté serveur et sert à adapter les modèles.</span>
        </label>
        <label className="block text-sm font-bold">Numéro de téléphone<input name="phone" required autoComplete="tel" className={CHAMP} /></label>
        <label className="block text-sm font-bold">Identifiant de connexion<input name="username" required autoComplete="username" placeholder="ex : kouame.a" className={CHAMP} /></label>
        <label className="block text-sm font-bold">Code de parrainage (facultatif)<input name="code_parrain" defaultValue={lireCode(ref) ?? ""} maxLength={12} autoCapitalize="characters" spellCheck={false} className={CHAMP} /></label>
        <label className="block text-sm font-bold">Mot de passe (8 caractères minimum)<input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={CHAMP} /></label>
        <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
          <input name="accord" type="checkbox" required className="mt-1 h-4 w-4 shrink-0" />
          <span>J’ai 18 ans ou plus, ou j’ai l’accord de mes parents pour utiliser cette plateforme.</span>
        </label>
        {verrouillees.length > 0 && (
          <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
            <input name="alerte" type="checkbox" className="mt-1 h-4 w-4 shrink-0" />
            <span>Si ma préparation n’est pas encore disponible, j’accepte d’être averti dans mon espace à son ouverture. Je peux retirer cette alerte à tout moment.</span>
          </label>
        )}
        <p className="text-sm text-slate-600">Ce compte ne t’inscrit pas officiellement au concours : cette démarche se fait auprès de l’organisateur.</p>
        <CaseConditions />
        <button className="btn btn-primaire w-full">Créer mon espace candidat</button>
      </form>
    </PageAuth>
  );
}
