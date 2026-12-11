import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const DEFAULT_HOME_COPY = {
  heroTitle: "Préparer le BEPC ou le BAC avec un appui adapté au programme ivoirien",
  heroSubtitle: "Pose tes questions au tuteur, révise avec les cours et les annales de ta classe. Depuis son espace, le parent suit le travail de son enfant.",
  studentCta: "Créer un compte élève",
  parentCta: "Créer un compte parent",
  reassurance: "Cours, exercices et annales pour avancer à ton rythme.",
  tutorTitle: "Un tuteur pour travailler les questions de cours",
  tutorText: "Demande une explication et avance étape par étape, avec des exercices pour t’entraîner.",
  coursesTitle: "Cours et annales classés par niveau",
  coursesText: "Retrouve les ressources de 3e et de Terminale, rangées par matière et par niveau.",
  familyTitle: "Un espace de suivi pour les parents",
  familyText: "Consulte l’activité de ton enfant et gère son abonnement depuis l’espace parent.",
  plansTitle: "Choisir une offre selon les besoins de l’élève",
  plansText: "Compare les services et les tarifs affichés pour les offres actuellement disponibles.",
  closingTitle: "Commencer à réviser",
  closingText: "Crée un compte élève pour accéder au tuteur et aux ressources de ta classe.",
  closingCta: "Créer un compte élève",
};

export type HomeCopy = typeof DEFAULT_HOME_COPY;

function texteOuDefaut(valeur: unknown, defaut: string, max: number) {
  return typeof valeur === "string" && valeur.trim().length > 0 && valeur.length <= max
    ? valeur.trim()
    : defaut;
}

export const getSiteConfig = cache(async function getSiteConfig() {
  let data: {
    secondary_color?: string | null;
    homepage_copy?: unknown;
  } | null = null;
  try {
    const supabase = await createClient();
    const result = await supabase
      .from("site_public_config")
      .select("secondary_color, homepage_copy")
      .eq("id", 1)
      .maybeSingle();
    data = result.data;
  } catch {
    // L'accueil garde une identité lisible si Supabase ou la migration est indisponible.
  }

  const rawCopy = data?.homepage_copy && typeof data.homepage_copy === "object"
    ? data.homepage_copy as Record<string, unknown>
    : {};
  const copy = Object.fromEntries(
    Object.entries(DEFAULT_HOME_COPY).map(([key, fallback]) => [
      key,
      texteOuDefaut(rawCopy[key], fallback, 300),
    ]),
  ) as HomeCopy;
  const secondaryColor = data?.secondary_color;

  return {
    secondaryColor: typeof secondaryColor === "string" && /^#[0-9a-fA-F]{6}$/.test(secondaryColor)
      ? secondaryColor
      : "#20B486",
    copy,
  };
});
