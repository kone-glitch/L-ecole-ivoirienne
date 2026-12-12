"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Actualiser({ secondes = 60 }: { secondes?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), secondes * 1000);
    return () => clearInterval(t);
  }, [router, secondes]);
  return null;
}
