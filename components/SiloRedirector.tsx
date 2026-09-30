"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";

/**
 * Client navigation guard.
 *
 * The server Proxy and server-side requireAdmin() are authoritative for
 * /admin. Do not redirect based on a client-derived role here: an admin
 * authenticated by ADMIN_EMAIL may not have that email exposed to the
 * browser, and a temporary RLS/network failure must never turn into a
 * false "not admin" redirect.
 */
export default function SiloRedirector() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading || !user) return;

    // /admin authorization is enforced server-side by proxy.ts and
    // requireAdmin(). Keeping no client-side deny rule prevents a valid
    // admin session from being bounced merely because client role hydration
    // is delayed or unavailable.
  }, [user, loading, pathname, router]);

  return null;
}
