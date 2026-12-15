import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Laisse le lockfile parent hors du projet : Next doit scanner et tracer
  // uniquement le dépôt de l’École Ivoirienne.
  outputFileTracingRoot: projectRoot,
  turbopack: { root: projectRoot },
  experimental: {
    serverActions: { bodySizeLimit: "20mb" },
  },
  async headers() {
    const securite = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      // Pas d'affichage dans un autre site, pas de redirection des liens relatifs, pas de modules externes.
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    if (process.env.NODE_ENV === "production") {
      securite.push({ key: "Strict-Transport-Security", value: "max-age=15552000" });
    }
    return [{ source: "/:path*", headers: securite }];
  },
};

export default nextConfig;
