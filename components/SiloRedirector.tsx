"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";

/**
 * SILO REDIRECTOR: The Invisible Route Firewall.
 * Enforces contextual boundaries between Supply (Hosts) and Demand (Guests).
 * Operates entirely in memory. Cost = $0.00 Firebase Reads.
 */
export default function SiloRedirector() {
  const router = useRouter();
  const pathname = usePathname();
  
  // 🌟 ARCHITECTURAL UPGRADE: We assume AuthProvider now provides the `role` directly.
  // Do not fetch from Firestore here.
  const { user, role, loading } = useAuth();

  useEffect(() => {
    if (loading) return;

    // 1. NON-LOGGED IN USERS
    if (!user) {
      // If a logged-out user tries to access a protected Host/Admin route, kick to Auth/Home
      if (pathname.startsWith("/host/") && pathname !== "/host") {
        router.push("/?auth=required");
      }
      return;
    }

    // 2. THE HOST SILO
    if (role === "host") {
      // If Host goes to the generic homepage, route them to their workspace
      if (pathname === "/") {
        router.replace("/host/listings");
      }
      // Allow them to visit public /venues or /blog, but block them from Admin areas
      else if (pathname.startsWith("/admin")) {
        router.replace("/host/listings");
      }
      return;
    }

    // 3. THE GUEST SILO (The Escrow Shield)
    if (role === "guest" || role === "customer") {
      // Prevent Guests from accessing Host dashboards or Admin areas
      if (pathname.startsWith("/host/") || pathname.startsWith("/admin")) {
        router.replace("/");
      }
      return;
    }

    // 4. THE ADMIN SILO (God Mode)
    if (role === "admin") {
      if (pathname === "/") {
        router.replace("/admin/dashboard");
      }
      return;
    }

  }, [user, role, loading, pathname, router]);

  // Invisible Execution Layer
  return null; 
}
