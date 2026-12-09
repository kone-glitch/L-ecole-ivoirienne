import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

const PAGES = ["/", "/connexion", "/inscription", "/inscription-eleve"];
const ROBOTS = /bot|crawl|spider|slurp|preview|headless|curl|wget|python|monitor|lighthouse/i;

export async function POST(request: NextRequest) {
  const agent = request.headers.get("user-agent") ?? "";
  if (!agent || ROBOTS.test(agent)) return new NextResponse(null, { status: 204 });

  let corps: { path?: unknown; nouveau?: unknown } = {};
  try {
    corps = await request.json();
  } catch {
    return new NextResponse(null, { status: 204 });
  }
  const chemin = typeof corps.path === "string" ? corps.path : "";
  if (!PAGES.includes(chemin)) return new NextResponse(null, { status: 204 });

  await createAdminClient().rpc("record_visit", {
    p_path: chemin,
    p_new_visitor: corps.nouveau === true,
  });
  return new NextResponse(null, { status: 204 });
}
