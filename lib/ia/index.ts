import "server-only";

import { matieresSpeciales } from "@/lib/classe-examens";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { creerOpenRouter } from "./openrouter";
import { consigneAgent } from "./regles";
import { creerRouteur } from "./routeur";
import { creerTuteur } from "./tuteur";
import { creerTuteurClasse } from "./tuteur-classe";
import type { Motif, Notion, Programme } from "./perimetre";
import { rapprocherReferences, referencesDeNotion, type ExtraitIndex } from "./references-scolaires";
import type { DemandeIA, Depot } from "./types";

const AGENTS_DU_TUTEUR = new Set(["athena","newton","sofia","hermes"]);
type RoutageScolaire = { primary_model: string | null; fallback_model: string | null; minimum_tier: string; verified_adult: boolean };

async function routeScolaire(id: string, chapitre?: number): Promise<RoutageScolaire | null> {
  const { data, error } = await createAdminClient().rpc("ai_school_model_route", {
    p_user: id, p_school_chapter: chapitre ?? null,
  });
  return error ? null : (data?.[0] as RoutageScolaire | undefined) ?? null;
}

function creerDepot(): Depot {
  const admin = createAdminClient();
  return {
    async agent(id, utilisateurId, chapitreScolaireId) {
      const { data, error } = await admin
        .from("ai_agents")
        .select("id, name, department, for_students, rules, primary_model, fallback_model, max_output_tokens")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Registre des agents indisponible.");
      if (!data?.for_students) return data;
      if (data.department === "pedagogie" && AGENTS_DU_TUTEUR.has(id)) {
        if (!utilisateurId) return null;
        const route = await routeScolaire(utilisateurId, chapitreScolaireId);
        if (!route || (!route.verified_adult && id !== "athena")) return null;
        return { ...data, primary_model: route.primary_model, fallback_model: route.fallback_model,
          pedagogieMineur: !route.verified_adult };
      }

      if (!utilisateurId) return data;
      const offre = await admin.rpc("current_tier", { p_user: utilisateurId });
      if (offre.error || !offre.data) throw new Error("Abonnement indisponible.");
      const modeles = await admin
        .from("ai_tier_models")
        .select("primary_model, fallback_model")
        .eq("tier", offre.data)
        .maybeSingle();
      if (modeles.error) throw new Error("Modèles de l'offre indisponibles.");
      return { ...data, primary_model: modeles.data?.primary_model ?? null, fallback_model: modeles.data?.fallback_model ?? null };
    },
    async modele(id) {
      const { data, error } = await admin
        .from("ai_models")
        .select("id, input_usd_per_m, output_usd_per_m, reasoning")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Registre des modèles indisponible.");
      return (
        data && {
          ...data,
          input_usd_per_m: Number(data.input_usd_per_m),
          output_usd_per_m: Number(data.output_usd_per_m),
        }
      );
    },
    async reserver(d) {
      const { data, error } = await admin.rpc("ai_reserve_budget", {
        p_agent: d.agentId,
        p_model: d.modeleId,
        p_user: d.utilisateurId,
        p_input_tokens: d.jetonsEntree,
        p_output_tokens: d.jetonsSortie,
        p_purpose: d.objet,
        ...(d.chapitreScolaireId != null ? { p_school_chapter: d.chapitreScolaireId } : {}),
      });
      const ligne = data?.[0];
      // Sans réponse claire de la base, la requête n'est pas lancée.
      if (error || !ligne) return { statut: "erreur_budget", usageId: null };
      return { statut: ligne.status, usageId: ligne.usage_id };
    },
    async terminer(usageId, r) {
      const { error } = await admin.rpc("ai_finish_usage", {
        p_usage: usageId,
        p_billed: r.facture,
        p_cost: r.cout,
        p_input_tokens: r.jetonsEntree,
        p_output_tokens: r.jetonsSortie,
        p_generation: r.generationId,
        p_error: r.ok ? null : r.code,
      });
      if (error) throw new Error("Coût non enregistré.");
    },
  };
}

// Programme de l'élève connecté : classe, matières autorisées et leçons validées, lus en base.
async function programmeDe(utilisateurId: string): Promise<Programme | null> {
  const admin = createAdminClient();
  const { data: profil } = await admin
    .from("profiles")
    .select("level_id, levels(name)")
    .eq("id", utilisateurId)
    .eq("role", "student")
    .maybeSingle();
  if (!profil?.level_id) return null;

  const colonnes = "id, title, keywords, subject_id, subjects(name, slug)";
  const valides = () => admin.from("chapters").select(colonnes).not("validated_at", "is", null).order("id").limit(1000);
  const [permises, classe, ailleurs] = await Promise.all([
    admin.from("level_subjects").select("subject_id").eq("level_id", profil.level_id),
    valides().eq("level_id", profil.level_id),
    valides().neq("level_id", profil.level_id),
  ]);
  if (permises.error || classe.error || ailleurs.error) throw new Error("Programme indisponible.");

  const nom = (lien: unknown) => (([lien].flat()[0] as { name?: string } | undefined)?.name ?? "");
  const slug = (lien: unknown) => ([lien].flat()[0] as { slug?: string } | undefined)?.slug;
  const notion = (c: NonNullable<typeof classe.data>[number]): Notion => ({
    id: c.id,
    matiereId: c.subject_id,
    matiere: nom(c.subjects),
    matiereSlug: slug(c.subjects),
    titre: c.title,
    mots: c.keywords ?? [],
  });
  const matieres = permises.data.map((m) => m.subject_id as number);
  return {
    niveau: nom(profil.levels),
    niveauId: profil.level_id,
    matieres,
    notions: classe.data.filter((c) => matieres.includes(c.subject_id)).map(notion),
    autres: [...classe.data.filter((c) => !matieres.includes(c.subject_id)), ...ailleurs.data].map(notion),
  };
}

async function noterRefus({ agentId, utilisateurId, motif }: { agentId: string; utilisateurId: string; motif: Motif }) {
  const { error } = await createAdminClient()
    .from("ai_scope_refusals")
    .insert({ agent_id: agentId, user_id: utilisateurId, reason: motif });
  if (error) throw new Error("Refus non enregistré.");
}

async function bloquer(usageId: string) {
  const { error } = await createAdminClient().rpc("ai_block_answer", { p_usage: usageId });
  if (error) throw new Error("Blocage non enregistré.");
}

const niveauxOffre: Record<string, number | undefined> = { gratuit: 0, standard: 1, premium: 2 };

async function specialisteAccessible(utilisateurId: string, agentId: string, chapitre?: number): Promise<boolean> {
  const admin = createAdminClient();
  const [agent, offre] = await Promise.all([
    admin.from("ai_agents").select("min_tier").eq("id", agentId)
      .eq("enabled", true).eq("ready", true).eq("for_students", true).maybeSingle(),
    admin.rpc("current_tier", { p_user: utilisateurId }),
  ]);
  if (agent.error || offre.error || !agent.data) return false;
  const minimum = niveauxOffre[agent.data.min_tier];
  const route = chapitre != null && AGENTS_DU_TUTEUR.has(agentId) ? await routeScolaire(utilisateurId, chapitre) : null;
  if (chapitre != null && agentId !== "athena" && !route?.verified_adult) return false;
  const niveau = niveauxOffre[route?.minimum_tier ?? offre.data];
  return minimum !== undefined && niveau !== undefined && niveau >= minimum;
}

// Réponse limitée aux leçons validées du programme, pour tous les tuteurs spécialisés.
export function repondreEleve(demande: Parameters<ReturnType<typeof creerTuteur>>[0]) {
  return creerTuteur({
    executer: executerAgent, programmeDe, noterRefus, bloquer, specialisteAccessible,
    lireReferences: async (utilisateurId, { notion, niveauId }, question) => {
      const db = createAdminClient();
      const requete = notion.titre + " " + question.slice(0, 350);
      const fichesValidees = async () => {
        // La RPC déduit classe, offre et matières payées depuis le compte.
        const fiches = await db.rpc("lei_cours", {
          p_user: utilisateurId, p_espace: "scolaire", p_concours: null, p_subject: notion.matiereId,
          p_question: requete, p_limit: 5,
        });
        if (fiches.error) {
          console.error("[tuteur] index pédagogique indisponible", fiches.error.code);
          return [];
        }
        const candidats = (fiches.data ?? []) as ExtraitIndex[];
        if (!candidats.length) return [];
        const controles = await db.from("ai_knowledge").select("id, chapter, clair_origine, valide_le")
          .in("id", candidats.map(f => f.id)).eq("subject_id", notion.matiereId).eq("active", true);
        // Les fiches saisies et activées par l’admin n’ont pas d’origine Clair.
        const permis = (controles.data ?? []).filter(f => f.clair_origine == null ||
          (["clair", "fichier"].includes(f.clair_origine) && f.valide_le != null));
        return controles.error ? [] : referencesDeNotion(notion.titre, candidats, permis);
      };
      const coursPublies = async () => {
        if (!niveauId) return [];
        const eleve = await createClient();
        const { data: { user } } = await eleve.auth.getUser();
        if (user?.id !== utilisateurId) return [];
        const passages = await db.rpc("search_course_passages", {
          p_level_id: niveauId, p_question: requete, p_limit: 20,
        });
        const extraits = new Map<string, string>((passages.error ? [] : (passages.data ?? []) as ExtraitIndex[])
          .map(r => [r.id, r.extrait]));
        // Le texte de bibliothèque suit les règles RLS de l’élève connecté,
        // en plus du filtre public, classe, matière et type de cours.
        const scoped = () => eleve.from("resources").select("id, title, body")
          .eq("level_id", niveauId).eq("subject_id", notion.matiereId).eq("type", "cours").eq("published", true);
        const titre = notion.titre.replace(/[\\%_]/g, (c) => "\\" + c);
        const [indexes, textes] = await Promise.all([
          extraits.size ? scoped().in("id", [...extraits.keys()]) : Promise.resolve({data: [], error: null}),
          scoped().ilike("title", "%" + titre + "%").not("body", "is", null).order("id").limit(5),
        ]);
        const lus = [...(indexes.error ? [] : indexes.data ?? []), ...(textes.error ? [] : textes.data ?? [])];
        const uniques = new Map(lus.map(r => [String(r.id), r]));
        return referencesDeNotion(notion.titre, [...uniques].map(([id, r]) => ({
          id, title: r.title, kind: "cours", extrait: extraits.get(id) || r.body || "",
        })), [...uniques.keys()].map(id => ({id, chapter:null})));
      };
      const [fiches, cours] = await Promise.all([fichesValidees().catch(() => []), coursPublies().catch(() => [])]);
      return rapprocherReferences(fiches, cours);
    },
    decompterCourtoisie: async (utilisateurId, agentId, tokens) => {
      if (!(await specialisteAccessible(utilisateurId, agentId))) return "inaccessible";
      const { data, error } = await createAdminClient().rpc("consume_school_courtesy_tokens", {
        p_student: utilisateurId, p_tokens: tokens,
      });
      if (error) { console.error("[courtoisie] décompte indisponible", error.code); return "inaccessible"; }
      if (data === "ok" || data === "legacy") return "ok";
      return data === "limit" ? "limit" : "inaccessible";
    },
  })(demande);
}

export type Mission = { agentId: string | null; mission: string | null };

/**
 * Agent et mission de l'élève, selon son abonnement : l'élève ne choisit jamais.
 * Un agent éteint est remplacé par ATHENA. agentId null : aucun agent allumé, l'ancien tuteur répond.
 */
export async function missionDe(utilisateurId: string, offre: "gratuit" | "standard" | "premium"): Promise<Mission> {
  const admin = createAdminClient();
  const special = offre === "gratuit" && (await matieresSpeciales(utilisateurId)).toutes.length > 0;
  const [{ data: reglage }, { data: actifs }] = await Promise.all([
    admin.from("ai_missions_offres").select("agent_id, mission").eq("offre", special ? "special" : offre).maybeSingle(),
    admin.from("ai_agents").select("id").eq("enabled", true).eq("for_students", true),
  ]);
  const allume = (id?: string) => (id && actifs?.some((a) => a.id === id) ? id : null);
  return { agentId: allume(reglage?.agent_id) ?? allume("athena"), mission: reglage?.mission ?? null };
}

export function repondreClasse(demande: Parameters<ReturnType<typeof creerTuteurClasse>>[0]) {
  return creerTuteurClasse({ executer: executerAgent, noterRefus, bloquer })(demande);
}

// Un agent destiné aux élèves refuse de rédiger ici sans périmètre : passer par repondreEleve.
export function executerAgent(demande: DemandeIA) {
  return creerRouteur({
    depot: creerDepot(),
    fournisseur: creerOpenRouter(process.env.OPENROUTER_API_KEY),
    consigne: (agent, perimetre, cadre) => {
      const base = consigneAgent(agent, perimetre, cadre);
      if (!agent.pedagogieMineur) return base;
      return base + "\n" + [
        "En français clair, explique en courtes étapes adaptées à la classe. Demande ce que l’élève a essayé si cela l’aide.",
        "Pour une évaluation en cours, donne uniquement un indice ou un exemple différent : jamais le corrigé ni la réponse.",
        "Sépare un planning vérifié d’une suggestion. N’invente ni horaire, ni source, ni fiche.",
        "Ne divulgue ni données d’un autre élève, ni contenu fermé. Si la fiche manque, dis-le ; explique seulement une notion générale autorisée, sans citer de document non vérifié.",
      ].join("\n");
    },
  })(demande);
}
