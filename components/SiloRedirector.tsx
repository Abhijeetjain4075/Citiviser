"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";

/**
 * SILO REDIRECTOR: minimal client-side guard.
 * Any authenticated user may browse, book, and enter the host funnel
 * (listing promotes to host). Only /admin is fenced to admins here —
 * the edge proxy + requireAdmin() remain the real enforcement.
 */
export default function SiloRedirector() {
  const router = useRouter();
  const pathname = usePathname();
  
  // 🌟 ARCHITECTURAL UPGRADE: We assume AuthProvider now provides the `role` directly.
  // Do not fetch from Firestore here.
  const { user, role, loading } = useAuth();

  useEffect(() => {
    if (loading) return;

    // Edge proxy already bounces logged-out users with ?next= preserved;
    // this layer only handles the authenticated cases below.
    if (!user) return;

    // One account does both now (listing promotes to host): the only
    // client-side boundary left is keeping non-admins out of /admin.
    // Everything else (host funnel, homepage, venues) is open to any
    // authenticated role.
    if (pathname.startsWith("/admin") && role !== "admin") {
      router.replace("/");
    }

  }, [user, role, loading, pathname, router]);

  // Invisible Execution Layer
  return null; 
}
