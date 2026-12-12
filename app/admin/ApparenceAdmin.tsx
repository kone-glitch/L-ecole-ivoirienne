import Link from "next/link";
import { Palette } from "lucide-react";

export default function ApparenceAdmin() {
  return (
    <Link href="/admin/identite" className="admin-appearance-trigger">
      <Palette size={17} aria-hidden="true" />
      <span>Apparence</span>
    </Link>
  );
}
