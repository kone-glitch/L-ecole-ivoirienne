import { redirect } from "next/navigation";
import NeigeNoel from "../NeigeNoel";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { VERSION_ACCORD } from "@/lib/ia/accord";
import { specialDesEleves } from "@/lib/special-suivi";
import { etatAbonnement } from "@/lib/abonnement";
import { quizPublies } from "@/lib/quiz-publies";
import BandeauAbonnement from "../BandeauAbonnement";
import AvisDashboardSummary from "../AvisDashboardSummary";
import CarteParrainage from "../parrainage/CarteParrainage";
import { ajouterEnfant, lierEnfant, reinitialiserMotDePasseEnfant } from "./actions";
import { lireIdForfait, messagesEstimesPourEchanges } from "@/lib/abonnements-affichage";
import { ArrowRight, BookOpen, Clock3, CreditCard, GraduationCap, KeyRound, Link2, MessageSquare, School, ShieldCheck, UserRoundPlus, Users } from "lucide-react";
import styles from "./parent-mobile.module.css";

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Abidjan" });
const heure = (d: string) =>
  new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" });

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";
const initiales = (nom: string | null) => (nom || "Élève").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((mot) => mot.charAt(0).toLocaleUpperCase("fr-FR")).join("") || "É";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string; plan?: string; enfant?: string }>;
}) {
  const { erreur, ok, plan, enfant } = await searchParams;
  const planId = lireIdForfait(plan);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .single();
  if (moi?.role === "student") redirect("/eleve");

  const { data: enfants } = await supabase
    .from("profiles")
    .select("id, full_name, level_id")
    .eq("parent_id", user.id)
    .order("full_name")
    .order("id");
  const { data: niveaux } = await supabase
    .from("levels")
    .select("id, name")
    .eq("is_open", true)
    .order("position")
    .order("name");

  const ids = (enfants ?? []).map((e) => e.id);
  // Ne jamais interroger un enfant fourni seulement par l’URL.
  const choisi = enfants?.find((e) => e.id === enfant) ?? enfants?.[0];
  const maintenant = new Date();
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  // Abidjan est en UTC toute l’année. La semaine commence lundi.
  const lundi = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(),
    maintenant.getUTCDate() - ((maintenant.getUTCDay() + 6) % 7))).toISOString().slice(0, 10);
  const [seances, dernierResultat] = choisi ? await Promise.all([
    // La table des séances est réservée au serveur. choisi provient de la relation parent vérifiée ci-dessus.
    createAdminClient().from("seances_cours").select("etat, jour, heure")
      .eq("student_id", choisi.id).gte("jour", lundi).lte("jour", aujourdhui),
    supabase.from("quiz_attempts").select("quiz_title, score, total, examen, subjects(name)")
      .eq("student_id", choisi.id).gt("total", 0)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]) : [null, null];
  const coursEcoules = seances?.data?.filter((s) => s.etat !== "a_faire" ||
    Date.parse(`${s.jour}T${s.heure.slice(0, 5)}:00Z`) + 45 * 60_000 <= maintenant.getTime()) ?? [];
  const coursFaits = coursEcoules.filter((s) => s.etat === "faite").length;
  const progression = coursEcoules.length ? Math.round(100 * coursFaits / coursEcoules.length) : null;
  const resultat = dernierResultat?.data;
  const matiereResultat = ([resultat?.subjects].flat()[0] as { name?: string } | null | undefined)?.name;
  const nombre = new Intl.NumberFormat("fr-CI", { maximumFractionDigits: 1 });
  const { data: usage } = ids.length
    ? await supabase
        .from("usage_daily")
        .select("student_id, ai_questions")
        .in("student_id", ids)
        .eq("day", aujourdhui)
    : { data: [] };
  const { data: convs } = ids.length
    ? await supabase
        .from("conversations")
        .select("student_id, created_at")
        .in("student_id", ids)
        .order("created_at", { ascending: false })
        .limit(100)
    : { data: [] };

  // Le lien des résultats apparaît avec le premier quiz en ligne, et reste tant qu'il y a des notes.
  const { data: essais } = ids.length
    ? await supabase.from("quiz_attempts").select("id").in("student_id", ids).limit(1)
    : { data: [] };
  const enLigne = await quizPublies();
  const voirResultats = Boolean(essais?.length) || enLigne.quiz || enLigne.examens;

  // Ligne affichée seulement si l'accord du parent est exigé pour LEI Intelligence.
  const { data: reglageIA } = await createAdminClient()
    .from("ai_budget_control")
    .select("parental_consent_required")
    .maybeSingle();
  const { data: accords } = ids.length && reglageIA?.parental_consent_required
    ? await createAdminClient()
        .from("ai_parental_consents")
        .select("student_id")
        .in("student_id", ids)
        .eq("parent_id", user.id)
        .eq("version", VERSION_ACCORD)
        .is("revoked_at", null)
    : { data: null };

  const etatsEnfants = await Promise.all(
    (enfants ?? []).map(async (enfant) => [enfant.id, await etatAbonnement(enfant.id)] as const),
  );
  const offreDe = new Map(etatsEnfants);
  const specialDe = await specialDesEleves(ids);
  const nomNiveau = (id: number | null) => niveaux?.find((n) => n.id === id)?.name ?? "Niveau non défini";
  const prenom = (moi?.full_name ?? "").split(" ")[0];

  return (
    <main className={`parent-dashboard mx-auto max-w-5xl ${styles.parentApp}`}>
        <NeigeNoel />
      <header className={styles.entete}>
        <div>
          <p className={styles.marque}>L’École Ivoirienne</p>
          <h1>Espace Parent</h1>
        </div>
        <ShieldCheck size={24} aria-hidden="true" />
      </header>
      <AvisDashboardSummary />
      <BandeauAbonnement userId={user.id} role="parent" />
      {erreur ? <p role="alert" className="parent-notice parent-notice-error">{erreur}</p> : null}
      {ok ? <p role="status" className="parent-notice parent-notice-success">{ok}</p> : null}
      {planId ? (
        <p role="status" className="parent-notice parent-notice-success">
          Le forfait choisi est conservé. Après avoir ajouté ou lié un enfant, {" "}
          <Link href={`/parent/offres?plan=${planId}`} className="font-bold underline">reprends ici pour le lui attribuer</Link>.
        </p>
      ) : null}

      <section className={styles.accueil} aria-labelledby="parent-apercu-titre">
        <div className={styles.intro}>
          <div>
            <h2 id="parent-apercu-titre">Bonjour {prenom || "et bienvenue"}</h2>
            <p>Suis les révisions de ton enfant.</p>
          </div>
          <Link href={planId ? `/parent/offres?plan=${planId}` : choisi ? `/parent/offres?enfant=${encodeURIComponent(choisi.id)}` : "/parent/offres"} className={styles.action}>
            <CreditCard size={17} aria-hidden="true" /> Voir les offres
          </Link>
        </div>
        {enfants && enfants.length > 1 ? (
          <nav className={styles.enfants} aria-label="Choisir un enfant">
            {enfants.map((e) => (
              <Link key={e.id} href={`/parent?enfant=${encodeURIComponent(e.id)}${planId ? `&plan=${planId}` : ""}`}
                aria-current={choisi?.id === e.id ? "page" : undefined}>
                {e.full_name || "Élève"}
              </Link>
            ))}
          </nav>
        ) : null}
        {choisi ? (
          <>
            <div className={styles.identite}>
              <span className={styles.icone}><School size={21} aria-hidden="true" /></span>
              <div><strong>{choisi.full_name || "Élève"}</strong><p>{nomNiveau(choisi.level_id)}</p></div>
            </div>
            <div className={styles.indicateurs}>
              <section className={styles.carte} aria-labelledby="parent-progression">
                <div className={styles.carteTitre}>
                  <BookOpen size={18} aria-hidden="true" />
                  <h3 id="parent-progression">Progression cette semaine</h3>
                </div>
                {seances?.error ? <p>La progression n’a pas pu être chargée.</p> : progression === null ? (
                  <p>Aucune séance à compter cette semaine.</p>
                ) : (
                  <>
                    <strong className={styles.valeur}>{progression} %</strong>
                    <progress className={styles.progression} max={100} value={progression} aria-labelledby="parent-progression" />
                    <p>{coursFaits} séance{coursFaits === 1 ? "" : "s"} terminée{coursFaits === 1 ? "" : "s"} sur {coursEcoules.length} à ce jour.</p>
                  </>
                )}
              </section>
              <section className={styles.carte} aria-labelledby="parent-dernier-resultat">
                <div className={styles.carteTitre}>
                  <GraduationCap size={18} aria-hidden="true" />
                  <h3 id="parent-dernier-resultat">Dernier résultat</h3>
                </div>
                {dernierResultat?.error ? <p>Le résultat n’a pas pu être chargé.</p> : resultat ? (
                  <>
                    <strong className={styles.valeur}>{nombre.format(resultat.score)} / {nombre.format(resultat.total)}</strong>
                    <p>{[matiereResultat, resultat.quiz_title || (resultat.examen ? "Examen blanc" : "Quiz")].filter(Boolean).join(" · ")}</p>
                  </>
                ) : <p>Aucun résultat publié pour l’instant.</p>}
              </section>
              <section className={styles.carte} aria-labelledby="parent-mon-abonnement">
                <div className={styles.carteTitre}>
                  <CreditCard size={18} aria-hidden="true" />
                  <h3 id="parent-mon-abonnement">Mon abonnement</h3>
                </div>
                {(() => {
                  const offre = offreDe.get(choisi.id);
                  return (
                    <>
                      <span className={styles.badge}>{NOMS[offre?.offre ?? "gratuit"]}</span>
                      <p className={offre?.etat === "expire" ? styles.expire : offre?.etat === "bientot" ? styles.rappel : undefined}>
                        {offre?.etat === "expire" && offre.fin ? `Ancienne offre expirée le ${date(offre.fin)}`
                          : offre?.fin ? `Valable jusqu’au ${date(offre.fin)}` : "Sans date d’expiration"}
                      </p>
                    </>
                  );
                })()}
              </section>
            </div>
          </>
        ) : null}
      </section>

      <header className="parent-section-heading" aria-labelledby="parent-children-title">
        <div>
          <span className="parent-eyebrow">SUIVI FAMILIAL</span>
          <h2 id="parent-children-title">Mes enfants</h2>
          <p>Consulte leur activité récente et retrouve leurs conversations.</p>
        </div>
        <span className="parent-count" aria-label={`${enfants?.length ?? 0} enfant${(enfants?.length ?? 0) === 1 ? "" : "s"}`}>
          <Users size={16} aria-hidden="true" /> {enfants?.length ?? 0}
        </span>
      </header>
      {enfants && enfants.length > 0 ? (
        <div className="parent-children-grid mb-8 grid gap-4 sm:grid-cols-2">
          {(choisi ? [choisi] : []).map((e) => {
            const echanges = (usage ?? []).find((u) => u.student_id === e.id)?.ai_questions ?? 0;
            const derniere = (convs ?? []).find((c) => c.student_id === e.id)?.created_at;
            const abonnement = offreDe.get(e.id);
            const special = (specialDe.get(e.id) ?? []).filter((m) => m.actif);
            const detailAbonnement = abonnement?.etat === "expire" && abonnement.fin
              ? `Gratuit · dernier abonnement terminé le ${date(abonnement.fin)}`
              : abonnement?.fin && abonnement.etat !== "gratuit"
                ? `${NOMS[abonnement.offre]} · jusqu'au ${date(abonnement.fin)}`
                : NOMS[abonnement?.offre ?? "gratuit"];
            return (
              <section key={e.id} className="parent-child-card verre p-5">
                <header className="parent-child-heading">
                  <span className="parent-child-avatar" aria-hidden="true">
                    <Image src="/avatars/filleul.svg" alt="" width={96} height={96} className="parent-child-avatar-image" />
                    <span className="sr-only">{initiales(e.full_name)}</span>
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold leading-tight">{e.full_name}</h3>
                    <p className="parent-child-level"><School size={14} aria-hidden="true" /> {nomNiveau(e.level_id)}</p>
                  </div>
                </header>
                <dl className="parent-child-metrics mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div className="parent-child-metric">
                    <dt><MessageSquare size={14} aria-hidden="true" /> Échanges au tuteur</dt>
                    <dd>{messagesEstimesPourEchanges(echanges)}</dd>
                    <small>estimés aujourd’hui</small>
                  </div>
                  <div className="parent-child-metric">
                    <dt><Clock3 size={14} aria-hidden="true" /> Dernière activité</dt>
                    <dd>{derniere ? heure(derniere) : "Aucune"}</dd>
                  </div>
                </dl>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/70 p-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Abonnement de {e.full_name}</p>
                    <p className="font-extrabold text-slate-800">{detailAbonnement}</p>
                    {special.length ? <p className="text-sm text-slate-700">LEI Spécial : {special.map((m) => `${m.matiere} ${NOMS[m.niveau]} (jusqu’au ${date(m.fin)})`).join(", ")}</p> : null}
                  </div>
                  <Link href={`/parent/offres?enfant=${encodeURIComponent(e.id)}`} className="parent-child-link">
                    Voir les offres <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>
                {voirResultats ? (
                  <Link href={`/parent/resultats?enfant=${e.id}`} className="parent-child-link">
                    Carnet de notes : notes, progrès, erreurs <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                ) : null}
                <Link href="/parent/historique" className="parent-child-link">
                  Voir l’historique <ArrowRight size={16} aria-hidden="true" />
                </Link>
                {accords ? (
                  <Link href="/parent/accord-ia" className="parent-child-link">
                    <ShieldCheck size={16} aria-hidden="true" />
                    {accords.some((a) => a.student_id === e.id) ? "Nouveau tuteur IA : accord donné" : "Nouveau tuteur IA : donner mon accord"}
                  </Link>
                ) : null}
                <details className="parent-child-reset">
                  <summary><KeyRound size={15} aria-hidden="true" /> Mot de passe oublié ?</summary>
                  <form action={reinitialiserMotDePasseEnfant} className="parent-child-reset-form">
                    <input type="hidden" name="student_id" value={e.id} />
                    <label>
                      Nouveau mot de passe
                      <input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" />
                    </label>
                    <label>
                      Confirmer le mot de passe
                      <input name="confirmation" type="password" required minLength={8} maxLength={72} autoComplete="new-password" />
                    </label>
                    <button type="submit" className="parent-button parent-button-primary">Définir le mot de passe</button>
                    <small>Transmets le nouveau mot de passe directement à ton enfant.</small>
                  </form>
                </details>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="parent-empty-state mb-8">
          <span><Users size={22} aria-hidden="true" /></span>
          <div>
            <h3>Aucun enfant pour le moment</h3>
            <p>Ajoute un compte ou lie celui de ton enfant avec son code famille.</p>
          </div>
        </div>
      )}

      <section className={styles.gestion} aria-label="Gérer les enfants">
      <div className="parent-action-grid grid gap-4 md:grid-cols-2">
        <section className="parent-form-card verre-fort p-5">
          <header className="parent-form-heading">
            <span className="parent-form-icon"><UserRoundPlus size={18} aria-hidden="true" /></span>
            <div>
              <h2>Ajouter un enfant</h2>
              <p>Crée un compte élève lié à ton espace parent.</p>
            </div>
          </header>
          <form action={ajouterEnfant} className="mt-3 flex flex-col gap-3">
            {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
            <label className="block text-sm font-bold">
              Nom de l'enfant
              <input name="full_name" required className={CHAMP} />
            </label>
            <label className="block text-sm font-bold">
              Niveau
              <select name="level_id" required defaultValue="" className={CHAMP}>
                <option value="" disabled>Choisir</option>
                {niveaux?.map((n) => (
                  <option key={n.id} value={n.id}>{n.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-bold">
              Identifiant de connexion
              <input name="username" required placeholder="ex : kouame.a" className={CHAMP} />
            </label>
            <label className="block text-sm font-bold">
              Mot de passe de l'enfant
              <input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={CHAMP} />
            </label>
            <button type="submit" className="parent-button parent-button-primary w-full">
              <UserRoundPlus size={17} aria-hidden="true" /> Créer le compte
            </button>
          </form>
        </section>

        <section className="parent-form-card parent-link-card verre-fort h-fit p-5">
          <header className="parent-form-heading">
            <span className="parent-form-icon"><Link2 size={18} aria-hidden="true" /></span>
            <div>
              <h2>Lier un enfant déjà inscrit</h2>
              <p>Demande-lui le code famille affiché sur son espace élève.</p>
            </div>
          </header>
          <form action={lierEnfant} className="parent-code-form">
            {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
            <input
              name="code"
              required
              maxLength={6}
              placeholder="Code (6 caractères)"
              className="parent-code-input w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 uppercase"
            />
            <button type="submit" className="parent-button parent-button-primary shrink-0">
              <Link2 size={16} aria-hidden="true" /> Lier
            </button>
          </form>
        </section>
      </div>
      </section>
      <div className={styles.parrainage}><CarteParrainage userId={user.id} nom={moi?.full_name} href="/parent/parrainage" /></div>
    </main>
  );
}

