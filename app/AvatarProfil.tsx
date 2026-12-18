import { UserRound } from "lucide-react";

export default function AvatarProfil({ nom, espace }: { nom: string | null; espace: "eleve" | "parent" }) {
  const nomAffiche = nom?.trim() || (espace === "eleve" ? "Compte élève" : "Compte parent");
  const mots = nom?.normalize("NFC").trim().split(/\s+/).filter((mot) => /\p{L}/u.test(mot)) ?? [];
  const initiales = (mots.length > 1 ? [mots[0], mots[mots.length - 1]] : mots)
    .map((mot) => mot.match(/\p{L}/u)?.[0] ?? "")
    .join("")
    .toLocaleUpperCase("fr-FR");

  return (
    <div className="lei-profile-heading">
      <span className="lei-profile-avatar" aria-hidden="true">
        {initiales || <UserRound size={20} aria-hidden="true" />}
      </span>
      <div>
        <h1>Paramètres</h1>
        <p>{nomAffiche}</p>
      </div>
    </div>
  );
}
