import EspaceParrain from "@/app/parrainage/EspaceParrain";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const { ok, erreur } = await searchParams;
  return <EspaceParrain role="student" ok={ok} erreur={erreur} />;
}
