"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

// Renders children only for a SuperAdmin; anyone else is sent to the dashboard.
// The API enforces the same rule; this keeps other admins off the page.
export function SuperAdminOnly({ children }: { children: React.ReactNode }) {
  const { admin } = useAuth();
  const router = useRouter();
  const allowed = admin?.role === "SuperAdmin";

  useEffect(() => {
    if (admin && !allowed) router.replace("/ctrl");
  }, [admin, allowed, router]);

  return allowed ? <>{children}</> : null;
}
