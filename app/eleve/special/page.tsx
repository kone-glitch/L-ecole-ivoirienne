import EspaceSpecial from "@/app/special/EspaceSpecial";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; formule?: string }> }) {
  const { ok, formule } = await searchParams;
  return <EspaceSpecial espace="eleve" ok={ok} formule={Number(formule) || undefined} />;
}
