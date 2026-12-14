import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function BandeauPaiement() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("payments")
    .select("id")
    .eq("parent_id", user.id)
    .eq("status", "pending")
    .neq("provider", "saspay_sandbox")
    .not("provider_ref", "is", null)
    .gte("created_at", new Date(Date.now() - 48 * 3600000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  const paiement = data?.[0];
  if (!paiement) return null;

  return (
    <div className="mb-6 rounded-lg border border-orange-300 bg-orange-50 p-4 text-sm text-orange-800">
      Un paiement est en attente de confirmation.
      <Link href={`/paiement/retour?p=${paiement.id}`} className="ml-2 font-semibold underline">
        Vérifier mon paiement
      </Link>
    </div>
  );
}
