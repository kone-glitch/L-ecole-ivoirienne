import type { Metadata } from "next";
import { listerConcours } from "@/lib/concours";
import { nomPrepa, statutConcours } from "@/lib/concours/regles";
import Cadre from "./Cadre";
import Catalogue from "./Catalogue";

export const dynamic = "force-dynamic";
const title = "Prépa concours en Côte d’Ivoire | L’École Ivoirienne";
const description =
  "Prépa CAFOP, INFAS, ENA, ENS, ENSEA, INP-HB, police, gendarmerie, fonction publique : les préparations de L’École Ivoirienne, plateforme indépendante de formation.";
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/concours" },
  openGraph: { title, description, url: "/concours", siteName: "L’École Ivoirienne", locale: "fr_CI", type: "website", images: ["/logo-ecole.png"] },
};

export default async function Page() {
  const tous = await listerConcours();
  const cartes = (tous ?? [])
    .map((c) => ({
      slug: c.slug, prepa: nomPrepa(c), nom: c.nom, organisme: c.organisme, niveau: c.niveau, categorie: c.categorie?.nom ?? null,
      icone: c.categorie?.icone ?? "general", statut: statutConcours(c.sessions), disponible: c.disponible,
    }))
    .sort((a, b) => Number(b.disponible) - Number(a.disponible));
  // Les cours et tuteurs ne sont annoncés que s'ils existent. Les examens blancs ne sont pas encore construits.
  const ouvertes = cartes.some((c) => c.disponible);

  return (
    <Cadre>
      <div className="prepa-entete">
        <p className="prepa-surtitre">LEI Prépa Concours</p>
        <h1>Prépare ton avenir dès aujourd’hui.</h1>
        <p>
          {ouvertes
            ? "Prépare les concours en Côte d’Ivoire avec un accompagnement personnalisé, des tuteurs spécialisés, des cours et des exercices."
            : "Forme-toi aux concours en Côte d’Ivoire avec L’École Ivoirienne. Chaque préparation ouvre dès que ses cours, son programme et son tuteur spécialisé sont vérifiés."}
        </p>
      </div>
      {tous === null
        ? <p role="alert" className="concours-avis">Le catalogue est momentanément indisponible. Réessaie dans un instant.</p>
        : <Catalogue cartes={cartes} />}
    </Cadre>
  );
}
