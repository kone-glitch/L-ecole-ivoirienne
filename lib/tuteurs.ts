/** Profils visuels des tuteurs, sans donnée personnelle ni URL externe. */
export const TUTEUR_AVATARS = {
  "teacher-green": "Professeur vert",
  "teacher-orange": "Professeur orange",
  "sciences-blue": "Sciences bleu",
  "languages-purple": "Langues violet",
  "mentor-gold": "Mentor doré",
  "concours-teal": "Concours turquoise",
} as const;

export type TuteurAvatarKey = keyof typeof TUTEUR_AVATARS;

export const TUTEUR_AVATAR_KEYS = Object.keys(TUTEUR_AVATARS) as TuteurAvatarKey[];

export function avatarTuteur(key: string | null | undefined): string | null {
  if (!key || !Object.prototype.hasOwnProperty.call(TUTEUR_AVATARS, key)) return null;
  return `/avatars/tuteurs/${key}.svg`;
}

export function initialesTuteur(nom: string | null | undefined): string {
  const mots = (nom ?? "").trim().split(/\s+/).filter(Boolean);
  return (mots.length > 1 ? `${mots[0][0]}${mots[mots.length - 1][0]}` : mots[0]?.slice(0, 2) || "T").toLocaleUpperCase("fr-FR");
}


