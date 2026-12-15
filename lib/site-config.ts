import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_SITE_THEME,
  isSiteThemeId,
  siteTheme,
  type SiteThemeId,
} from "@/lib/site-themes";

export const DEFAULT_HOME_COPY = {
  heroTitle: "Comprends tes cours, prépare ton examen ou ton concours",
  heroSubtitle: "En 3e et en Terminale, le tuteur t’explique chaque leçon pas à pas, selon le programme ivoirien. Les candidats aux concours ont leur propre espace, et les parents suivent le travail de leur enfant.",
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

export type SiteCitation = {
  id: string;
  citation: string;
  attribution: string | null;
};

function texteOuDefaut(valeur: unknown, defaut: string, max: number) {
  return typeof valeur === "string" && valeur.trim().length > 0 && valeur.length <= max
    ? valeur.trim()
    : defaut;
}

export const getSiteConfig = cache(async function getSiteConfig() {
  let data: {
    secondary_color?: string | null;
    secondary_color_override?: string | null;
    active_theme?: string | null;
    homepage_copy?: unknown;
  } | null = null;
  let citations: SiteCitation[] = [];
  try {
    const supabase = await createClient();
    const [configuration, citationsActives] = await Promise.all([
      supabase
        .from("site_public_config")
        .select("secondary_color, secondary_color_override, active_theme, homepage_copy")
        .eq("id", 1)
        .maybeSingle(),
      supabase
        .from("site_citations")
        .select("id, citation, attribution")
        .eq("is_active", true)
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(8),
    ]);
    data = configuration.data;
    citations = (citationsActives.data ?? []) as SiteCitation[];
  } catch {
    // Les valeurs par défaut gardent une interface lisible si la migration est absente.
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
  const activeTheme: SiteThemeId = isSiteThemeId(data?.active_theme)
    ? data.active_theme
    : DEFAULT_SITE_THEME;
  const secondaryOverride = data?.secondary_color_override;
  const secondaryColorOverride = typeof secondaryOverride === "string" && /^#[0-9a-fA-F]{6}$/.test(secondaryOverride)
    ? secondaryOverride.toUpperCase()
    : null;

  return {
    activeTheme,
    secondaryColor: secondaryColorOverride ?? siteTheme(activeTheme).accent,
    secondaryColorOverride,
    copy,
    citations,
  };
});
