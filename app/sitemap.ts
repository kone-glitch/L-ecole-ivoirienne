import type { MetadataRoute } from "next";
import { listerConcours } from "@/lib/concours";

export const dynamic = "force-dynamic";
const SITE = process.env.SITE_URL || "https://l-ecole-ivoirienne.vercel.app";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const concours = (await listerConcours()) ?? [];
  return [
    ...["/", "/concours", "/offres/standard", "/offres/premium", "/inscription-eleve", "/inscription"].map((p) => ({ url: new URL(p, SITE).href })),
    ...concours.map((c) => ({ url: new URL(`/concours/${c.slug}`, SITE).href })),
  ];
}
