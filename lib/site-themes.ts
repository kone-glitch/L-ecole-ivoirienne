export const SITE_THEMES = [
  {
    id: "noir-or",
    label: "Noir & Or",
    description: "Noir charbon, surfaces ivoire et accents dorés discrets.",
    page: "#17181B",
    surface: "#222428",
    text: "#F3EFE6",
    muted: "#BBB5AA",
    border: "#3A3B3E",
    primary: "#C6A34A",
    primaryStrong: "#9B7A29",
    link: "#E0C676",
    accent: "#D5B45F",
    accentSoft: "#302B1F",
    sidebar: "#101113",
    onAccent: "#17181B",
    radiusCard: "0.65rem",
    radiusControl: "0.45rem",
  },
  {
    id: "ivoire-emeraude",
    label: "Ivoire & Émeraude",
    description: "Fond ivoire, vert profond et accents émeraude.",
    page: "#F7F5EF",
    surface: "#FFFDF8",
    text: "#20332E",
    muted: "#60716B",
    border: "#D6E3DC",
    primary: "#0B7A4B",
    primaryStrong: "#075B38",
    link: "#0B7A4B",
    accent: "#20B486",
    accentSoft: "#E4F4ED",
    sidebar: "#123D31",
    onAccent: "#FFFFFF",
    radiusCard: "1.15rem",
    radiusControl: "0.8rem",
  },
  {
    id: "encre-terre",
    label: "Encre & Terre cuite",
    description: "Indigo d’encre, argile chaude et repères safran.",
    page: "#F1F3F8",
    surface: "#FFFFFF",
    text: "#252D4B",
    muted: "#626C83",
    border: "#D9DFEB",
    primary: "#2E3A68",
    primaryStrong: "#20294F",
    link: "#A94735",
    accent: "#C9634E",
    accentSoft: "#F8EAE5",
    sidebar: "#222B50",
    onAccent: "#FFFFFF",
    radiusCard: "0.4rem",
    radiusControl: "0.3rem",
  },
  {
    id: "bleu-safran",
    label: "Bleu & Safran",
    description: "Bleu profond pour rester concentré, jaune doré pour des repères chaleureux.",
    page: "#F5F7FB",
    surface: "#FFFFFF",
    text: "#192B43",
    muted: "#596A80",
    border: "#D9E1EC",
    primary: "#1F3A5F",
    primaryStrong: "#142943",
    link: "#805900",
    accent: "#E3A008",
    accentSoft: "#FFF4D6",
    sidebar: "#172B45",
    onAccent: "#FFFFFF",
    radiusCard: "0.75rem",
    radiusControl: "0.6rem",
  },
] as const;

export type SiteThemeId = (typeof SITE_THEMES)[number]["id"];

export const DEFAULT_SITE_THEME: SiteThemeId = "ivoire-emeraude";

export function isSiteThemeId(value: unknown): value is SiteThemeId {
  return SITE_THEMES.some((theme) => theme.id === value);
}

export function siteTheme(value: unknown) {
  return SITE_THEMES.find((theme) => theme.id === value) ?? SITE_THEMES[1];
}
