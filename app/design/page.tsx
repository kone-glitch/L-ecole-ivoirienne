import { redirect } from "next/navigation";
import { requirePrincipalAdmin } from "@/lib/admin-access";

export default async function Page() {
  await requirePrincipalAdmin();
  redirect("/admin/identite");
}
