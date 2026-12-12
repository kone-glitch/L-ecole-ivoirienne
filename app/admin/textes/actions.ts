"use server";

import { redirect } from "next/navigation";

export async function enregistrerTextesSite(): Promise<never> {
  redirect("/admin");
}
