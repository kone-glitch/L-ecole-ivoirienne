import "server-only";
import { randomInt } from "node:crypto";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function nouveauCodeFamille(): string {
  return Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}
export function codeFamilleValide(code: string | null | undefined): boolean {
  return typeof code === "string" && /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(code);
}
