import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "L’École Ivoirienne",
    short_name: "École Ivoirienne",
    description: "Cours, tuteur et préparation aux examens ivoiriens.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f3ea",
    theme_color: "#0b6b4f",
    lang: "fr",
    icons: [{ src: "/logo-ecole.png", sizes: "245x256", type: "image/png", purpose: "maskable" }],
  };
}
