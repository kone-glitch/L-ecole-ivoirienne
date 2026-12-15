import type { MetadataRoute } from "next";

const SITE = process.env.SITE_URL || "https://l-ecole-ivoirienne.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/eleve", "/parent", "/candidat", "/paiement", "/api", "/auth"] },
    sitemap: new URL("/sitemap.xml", SITE).href,
  };
}
