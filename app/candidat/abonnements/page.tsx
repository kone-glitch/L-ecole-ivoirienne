import EspaceSpecial from "@/app/special/EspaceSpecial";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  return <EspaceSpecial espace="candidat" ok={(await searchParams).ok} />;
}
