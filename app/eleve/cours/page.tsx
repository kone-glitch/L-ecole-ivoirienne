import { redirect } from "next/navigation";
import Link from "next/link";
import LienQuizDuCours from "../quiz/LienQuizDuCours";
import { agirParcours } from "./parcours-actions";
import ParcoursSeances from "./ParcoursSeances";
import Contenu from "../tuteur/Contenu";
import { urlFicheTuteur } from "@/lib/fiche-tuteur-lecture";
import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { adminUserHasPermission } from "@/lib/admin-access";
import { matiereDeLaClasse, matieresDeClasse } from "@/lib/matieres-classe";
import BoutonPdf from "./BoutonPdf";
import BoutonCopie from "../telechargements/BoutonCopie";
import { offresAvec, peutTelecharger as droitTelecharger } from "@/lib/classe-examens";
import { nomLeconClassee } from "@/lib/lecons";
import { nomMatierePC, positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import { InvitationBibliotheque } from "../DecouverteBibliotheque";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("role, full_name, level_id")
    .eq("id", user.id)
    .single();
  const siteHote = (() => {
    try {
      return new URL(process.env.SITE_URL || "https://ecoleivoirienne.online").host;
    } catch {
      return "ecoleivoirienne.online";
    }
  })();
  const dateDuJour = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" }).format(new Date());

  // Un élève ouvre seulement les documents de sa classe. La base applique la même règle.
  const lecture = supabase.from("resources").select("title, type, body, file_path, lecon_no, level_id, subject_id, subjects(name)").eq("id", id ?? "");
  const { data: lu } = await (moi?.role === "student" ? lecture.eq("level_id", moi.level_id ?? 0) : lecture).maybeSingle();
  const contenu = moi?.role === "student" && lu?.subject_id != null && !await matiereDeLaClasse(moi.level_id ?? 0, lu.subject_id) ? null : lu;

  if (moi?.role === "student" && id) {
    const parcours = await agirParcours(id, "lire");
    const titreDecouverte = parcours.statut === "ok" && !contenu
      ? (await supabase.rpc("bibliotheque_decouverte", { p_ressource: id }).maybeSingle<{ titre: string }>()).data?.titre
      : null;
    if (parcours.statut !== "non_configure") return (
      <main className="student-course-page mx-auto grid max-w-2xl gap-4 px-4 py-8">
        <Link href="/eleve/bibliotheque" className="text-sm text-slate-600 underline">← Bibliothèque</Link>
        <h1 className="text-2xl font-bold">{contenu?.title ?? titreDecouverte ?? "Leçon"}</h1>
        {parcours.statut === "ok"
          ? <ParcoursSeances id={id} initial={parcours} />
          : <p role="status">Cette leçon n’est pas encore disponible.</p>}
      </main>
    );
  }

  if (!contenu && moi?.role === "student" && moi.level_id && id
    && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    const { data: lecon } = await supabase.rpc("bibliotheque_decouverte", { p_ressource: id }).maybeSingle<{
      titre: string; matiere: string; body: string | null;
    }>();
    if (lecon?.body && (await matieresDeClasse(moi.level_id)).some((m) => m.name === lecon.matiere)) {
      return (
        <main className="student-course-page mx-auto max-w-2xl px-6 py-10">
          <Link href="/eleve/bibliotheque" className="text-sm text-slate-600 underline print:hidden">← Bibliothèque</Link>
          <header className="my-4">
            <p>Découverte gratuite · {lecon.matiere}</p>
            <h1 className="text-2xl font-bold">{lecon.titre}</h1>
          </header>
          <article className="student-document-card mb-6 min-w-0 break-words rounded-lg border bg-white p-5 leading-relaxed print:hidden">
            <Contenu texte={lecon.body} />
          </article>
          <LienQuizDuCours id={id} supabase={supabase} />
          <InvitationBibliotheque />
        </main>
      );
    }
  }

  if (!contenu) {
    return (
      <main className="student-course-page mx-auto max-w-2xl px-6 py-10">
        <p className="mb-4 text-slate-700">
          Ce contenu est introuvable, ou il n’est pas prévu pour ta classe ou ton offre.
        </p>
        <Link href="/eleve/bibliotheque" className="text-emerald-700 underline">Retour à la bibliothèque</Link>
      </main>
    );
  }

  const positions = contenu.lecon_no && contenu.level_id && contenu.subject_id
    ? (await lireOrdreLecons(contenu.level_id, contenu.subject_id)).positions[contenu.subject_id] ?? {} : {};
  const affichage = positionsAfficheesPC(contenu.level_id, contenu.subject_id, positions, contenu.lecon_no);
  const titre = nomLeconClassee(affichage, contenu.lecon_no, contenu.title) ?? contenu.title;
  const sujet = ([contenu.subjects].flat()[0] as { name?: string } | undefined)?.name;
  const matiereVisible = nomMatierePC(sujet ?? "", contenu.level_id, contenu.subject_id, positions, contenu.lecon_no);
  const peutTelecharger = (moi?.role === "admin"
    && await adminUserHasPermission(user.id, "content:manage"))
    || await droitTelecharger(user.id, contenu.subject_id);

  return (
    <main className="student-course-page mx-auto max-w-2xl px-6 py-10">
      <Link href="/eleve/bibliotheque" className="text-sm text-slate-600 underline print:hidden">← Bibliothèque</Link>
      <header className="doc-marque">
        <Image src="/logo-ecole.png" alt="" width={245} height={256} className="doc-marque-logo" />
        <div>
          <strong>L’École Ivoirienne</strong>
          <span>Apprendre aujourd’hui, bâtir demain · {siteHote}</span>
        </div>
      </header>
      <h1 className="mb-1 mt-4 text-2xl font-bold">{titre}</h1>
      <p className="mb-6 text-sm text-slate-600 print:hidden">{matiereVisible ? `${matiereVisible} · ` : ""}{contenu.type}</p>

      <div className="student-course-actions mb-6 flex flex-wrap gap-3 print:hidden">
        {contenu.type === "cours" && contenu.body && moi?.role === "student" && id ? (
          <Link href={urlFicheTuteur(id)} prefetch={false} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
            Lire le cours dans le tuteur
          </Link>
        ) : contenu.body && moi?.role === "student" ? (
          <Link href={`/eleve/tuteur?fiche=${id}`} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
            Me l’expliquer en détail
          </Link>
        ) : null}
        {peutTelecharger ? (
          <>
            {contenu.body && moi?.role === "student" && id && user.id ? (
              <BoutonCopie id={id} eleve={user.id} genre="ressource" titre={titre}
                matiere={matiereVisible || undefined}
                numero={contenu.lecon_no} libelle="Garder dans mes téléchargements" />
            ) : null}
            {contenu.body && (
              <a href={`/telecharger?id=${id}&format=doc`} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
                Télécharger (Word)
              </a>
            )}
            {contenu.body && <BoutonPdf />}
            {contenu.file_path && (
              <a href={`/telecharger?id=${id}&format=pdf`} className="rounded-lg border border-emerald-600 px-4 py-2 font-semibold text-emerald-700 hover:bg-emerald-50">
                Télécharger le fichier PDF
              </a>
            )}
          </>
        ) : (
          <p className="rounded bg-orange-50 p-3 text-sm text-orange-800">
            Le téléchargement est compris dans les offres {await offresAvec("telechargements")}.
          </p>
        )}
      </div>

      {contenu.body ? (
        <>
          <article
            className={`student-document-card whitespace-pre-wrap rounded-lg border bg-white p-5 leading-relaxed print:border-0 print:p-0 ${peutTelecharger ? "" : "print:hidden"}`}
          >
            {contenu.body}
          </article>
          {contenu.type === "cours" && moi?.role === "student" && id ? <LienQuizDuCours id={id} supabase={supabase} /> : null}
          {!peutTelecharger && (
            <p className="hidden print:block">
              L’impression est réservée aux offres {await offresAvec("telechargements")}.
            </p>
          )}
          <footer className="doc-pied">
            Document réservé à {moi?.full_name || "un élève inscrit"} · {dateDuJour} · L’École Ivoirienne · {siteHote}
          </footer>
        </>
      ) : (
        <p className="text-slate-600">Ce contenu est disponible uniquement en fichier.</p>
      )}
    </main>
  );
}
