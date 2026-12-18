import Link from "next/link";
import type { createClient } from "@/lib/supabase/server";

export default async function LienQuizDuCours({id,supabase}: {id:string;supabase:Awaited<ReturnType<typeof createClient>>}) {
  const {data:quiz}=await supabase.rpc("quiz_chrono_de_cours",{p_ressource:id});
  if(typeof quiz!=="string") return null;
  return <Link href={`/eleve/quiz/${quiz}`} prefetch={false} className="student-button student-button-primary my-4 print:hidden">Faire le quiz de cette leçon</Link>;
}
