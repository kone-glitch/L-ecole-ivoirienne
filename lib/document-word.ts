import type { SupabaseClient } from "@supabase/supabase-js";

// Documents Word (.doc) aux couleurs de L'École Ivoirienne : fiches de cours et conversations du tuteur.

export function echapper(texte: string) {
  return texte.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function enDocument(titre: string, texte: string, marque: MarqueDocument) {
  const blocs = texte
    .replace(/\r/g, "")
    // Un titre collé à son paragraphe reste un titre.
    .replace(/^#{1,2} .+$/gm, "\n$&\n")
    .split(/\n{2,}/)
    .map((bloc) => bloc.trim())
    .filter(Boolean)
    .map((b) => {
      if (b.startsWith("## ")) return `<h3>${echapper(b.slice(3))}</h3>`;
      if (b.startsWith("# ")) return `<h2>${echapper(b.slice(2))}</h2>`;
      return `<p>${echapper(b).replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>")}</p>`;
    });
  return (
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">` +
    `<head><meta charset="utf-8"><title>${echapper(titre)}</title>` +
    `<style>body{font-family:Calibri,Arial,sans-serif;font-size:12pt;line-height:1.5}h1{color:#047857}</style></head>` +
    `<body>` +
    `<table style="border-bottom:3px solid #F77F00;width:100%;margin-bottom:12pt"><tr>` +
    `<td style="width:52pt"><img src="${echapper(marque.logo)}" width="44" height="46" alt=""></td>` +
    `<td><b style="color:#123D31;font-size:13pt">L’École Ivoirienne</b><br>` +
    `<span style="color:#60716B;font-size:9pt">Apprendre aujourd’hui, bâtir demain · ${echapper(marque.site)}</span></td>` +
    `</tr></table>` +
    `<h1>${echapper(titre)}</h1>${blocs.join("")}` +
    `<p style="color:#60716B;font-size:8pt;text-align:center;border-top:1px solid #D6E3DC;padding-top:6pt;margin-top:18pt">` +
    `Document réservé à ${echapper(marque.eleve)} · ${echapper(marque.date)} · L’École Ivoirienne · ${echapper(marque.site)}</p>` +
    `</body></html>`
  );
}

export type MarqueDocument = { eleve: string; date: string; site: string; logo: string };

export async function marqueDocument(supabase: SupabaseClient, userId: string): Promise<MarqueDocument> {
  const { data: profil } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  const base = (() => {
    try {
      return new URL(process.env.SITE_URL || "https://ecoleivoirienne.online");
    } catch {
      return new URL("https://ecoleivoirienne.online");
    }
  })();
  return {
    eleve: profil?.full_name || "un élève inscrit",
    date: new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" }).format(new Date()),
    site: base.host,
    logo: new URL("/logo-ecole.png", base).toString(),
  };
}

export function nomDeFichier(titre: string, parDefaut: string) {
  return (
    titre
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9 _-]/g, "")
      .trim()
      .replace(/\s+/g, "_")
      .slice(0, 80) || parDefaut
  );
}
