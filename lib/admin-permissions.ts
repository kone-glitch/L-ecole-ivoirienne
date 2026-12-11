export const ADMIN_PERMISSION_OPTIONS = [
  { id: "content:manage", label: "Gérer les contenus de la bibliothèque" },
  { id: "knowledge:manage", label: "Gérer les connaissances de l’IA" },
  { id: "conversations:read", label: "Consulter les conversations" },
  { id: "conversations:manage", label: "Supprimer et purger les conversations" },
  { id: "users:read", label: "Consulter les utilisateurs" },
  { id: "users:manage", label: "Gérer les abonnements des utilisateurs" },
  { id: "families:read", label: "Consulter les familles" },
  { id: "stats:read", label: "Consulter les statistiques" },
  { id: "reviews:manage", label: "Gérer les avis reçus" },
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSION_OPTIONS)[number]["id"];

export function hasAdminPermission(
  permissions: readonly AdminPermission[],
  required: AdminPermission,
) {
  if (permissions.includes(required)) return true;
  return (
    (required === "users:read" && permissions.includes("users:manage")) ||
    (required === "conversations:read" && permissions.includes("conversations:manage"))
  );
}
