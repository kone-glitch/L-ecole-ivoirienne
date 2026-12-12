import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Laisse le lockfile parent hors du projet : Next doit scanner et tracer
  // uniquement le dépôt de l’École Ivoirienne.
  outputFileTracingRoot: projectRoot,
  turbopack: { root: projectRoot },
  experimental: {
    serverActions: { bodySizeLimit: "20mb" },
  },
};

export default nextConfig;
