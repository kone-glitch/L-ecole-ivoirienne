import "server-only";
import { repondreEleve } from "@/lib/ia";
import { createClient } from "@/lib/supabase/server";
import { repondreAvecBudget } from "@/lib/tuteur-budget";

export function demanderIADepensee(question: string, historique: { role: string; content: string }[], noterUsage?: (usageId: string) => void) {
  return repondreAvecBudget(question, historique, async () => {
    const client = await createClient();
    const { data: { user } } = await client.auth.getUser();
    return user?.id ?? null;
  }, repondreEleve, noterUsage);
}
