import { ageAu, dateNaissanceValide } from "./age.ts";

export const PAGE_NAISSANCE = "/eleve/date-naissance";
const ORIGINE = "https://ecole-ivoirienne.invalid";
type Profil = { role: string; birth_date: string | null };

export function naissanceManquante(profil: Profil | null | undefined): boolean {
  return profil?.role === "student" && profil.birth_date === null;
}

export function estEspaceEleve(chemin: string): boolean {
  return chemin === "/eleve" || chemin.startsWith("/eleve/");
}

export function conserveRetourEleve(retour: unknown): string {
  if (typeof retour !== "string" || !retour.startsWith("/") || retour.startsWith("//") ||
      retour.length > 1500 || /[\\\u0000-\u001f\u007f]/.test(retour)) return "/eleve";
  try {
    const url = new URL(retour, ORIGINE);
    if (url.origin !== ORIGINE || /%2f|%5c|%0[0-9a-f]|%1[0-9a-f]|%7f/i.test(url.pathname)) return "/eleve";
    if (url.pathname === PAGE_NAISSANCE || url.pathname.startsWith(PAGE_NAISSANCE + "/")) return "/eleve";
    if (url.pathname === "/paiement/choisir") {
      const plan = url.searchParams.get("plan");
      if (!plan || !/^[1-9]\d{0,8}$/.test(plan) || url.searchParams.get("retour") !== "/eleve/offres") return "/eleve";
      return "/paiement/choisir?" + new URLSearchParams({ plan, retour: "/eleve/offres" }).toString();
    }
    if (!estEspaceEleve(url.pathname) && url.pathname !== "/candidat") return "/eleve";
    url.searchParams.delete("_rsc");
    return url.pathname + url.search + url.hash;
  } catch {
    return "/eleve";
  }
}

export function lienDateNaissance(retour: unknown, erreur?: "date" | "sauvegarde"): string {
  const params = new URLSearchParams({ retour: conserveRetourEleve(retour) });
  if (erreur) params.set("erreur", erreur);
  return PAGE_NAISSANCE + "?" + params.toString();
}

export function dateNaissanceEleve(valeur: unknown, aujourdHui = new Date()): string | null {
  const date = dateNaissanceValide(valeur);
  if (!date.ok || date.date > aujourdHui.toISOString().slice(0, 10)) return null;
  const age = ageAu(date.date, aujourdHui);
  return age >= 4 && age <= 120 ? date.date : null;
}
