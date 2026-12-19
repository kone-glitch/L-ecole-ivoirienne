import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "L’École Ivoirienne",
    short_name: "École Ivoirienne",
    description: "Cours, tuteur et préparation aux examens ivoiriens.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F7F7F4",
    theme_color: "#0B4F3A",
    lang: "fr",
    icons: [
      { src: "/pwa/lei-noel-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/lei-noel-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/lei-noel-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
