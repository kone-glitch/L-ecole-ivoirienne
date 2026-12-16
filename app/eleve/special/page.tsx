import EspaceSpecial from "@/app/special/EspaceSpecial";
import { lireChoix } from "@/lib/special-regles";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; choix?: string }> }) {
  const { ok, choix } = await searchParams;
  return <EspaceSpecial espace="eleve" ok={ok} demandes={lireChoix(choix)} />;
}
