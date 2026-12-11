import "server-only";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_PERMISSION_OPTIONS, hasAdminPermission, type AdminPermission } from "@/lib/admin-permissions";

export type AdminContext = {
  userId: string;
  isPrincipal: boolean;
  permissions: AdminPermission[];
};

export async function getAdminContext(): Promise<AdminContext> {
  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user) redirect("/connexion");

  const admin = createAdminClient();
  const [{ data: profile }, { data: control, error: controlError }] = await Promise.all([
    admin.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    admin.from("platform_admin_control").select("primary_admin_id").eq("singleton", true).maybeSingle(),
  ]);

  if (profile?.role !== "admin" || controlError || !control) redirect("/acces-refuse");

  const isPrincipal = control.primary_admin_id === user.id;
  if (isPrincipal) {
    return {
      userId: user.id,
      isPrincipal: true,
      permissions: ADMIN_PERMISSION_OPTIONS.map((permission) => permission.id),
    };
  }

  const { data: member } = await admin
    .from("admin_members")
    .select("permissions, active")
    .eq("user_id", user.id)
    .maybeSingle();

  const permissions = member?.active
    ? (member.permissions as AdminPermission[])
    : [];
  if (permissions.length === 0) redirect("/acces-refuse");

  return { userId: user.id, isPrincipal: false, permissions };
}

export async function adminUserHasPermission(
  userId: string,
  permission: AdminPermission,
): Promise<boolean> {
  const admin = createAdminClient();
  const [{ data: profile }, { data: control }] = await Promise.all([
    admin.from("profiles").select("role").eq("id", userId).maybeSingle(),
    admin.from("platform_admin_control").select("primary_admin_id").eq("singleton", true).maybeSingle(),
  ]);
  if (profile?.role !== "admin" || !control) return false;
  if (control.primary_admin_id === userId) return true;

  const { data: member } = await admin
    .from("admin_members")
    .select("permissions, active")
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(
    member?.active &&
    hasAdminPermission(member.permissions as AdminPermission[], permission),
  );
}

export async function isPrimaryAdminUser(userId: string): Promise<boolean> {
  const { data: control, error } = await createAdminClient()
    .from("platform_admin_control")
    .select("primary_admin_id")
    .eq("singleton", true)
    .maybeSingle();
  return !error && control?.primary_admin_id === userId;
}

export async function requireAdminPermission(permission: AdminPermission) {
  const context = await getAdminContext();
  if (!context.isPrincipal && !hasAdminPermission(context.permissions, permission)) {
    redirect("/acces-refuse");
  }
  return context;
}

export async function requirePrincipalAdmin() {
  const context = await getAdminContext();
  if (!context.isPrincipal) redirect("/acces-refuse");
  return context;
}
