import { NextResponse } from "next/server";
import { lireCatalogueClair } from "@/lib/clair-catalogue";
import { CLAIR } from "@/lib/clair-regles";

export const dynamic = "force-dynamic";

// Lecture seule, sans compte : ces informations sont déjà publiques sur le site.
export async function GET() {
  const entetes = { "Access-Control-Allow-Origin": CLAIR, Vary: "Origin" };
  const catalogue = await lireCatalogueClair().catch(() => null);
  if (!catalogue)
    return NextResponse.json({ erreur: "Catalogue momentanément indisponible." }, { status: 503, headers: { ...entetes, "Cache-Control": "no-store" } });
  return NextResponse.json(catalogue, {
    headers: { ...entetes, "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" },
  });
}
