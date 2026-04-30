"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";

export default function SiloRedirector() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading || !user) return;

    let isMounted = true;
    const enforceSilo = async () => {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (snap.exists() && isMounted) {
          const role = snap.data().role || "guest";
          // If a Host lands on the homepage, instantly route them to their workspace
          if (role === "host") {
            router.push("/host/listings");
          }
        }
      } catch (err) {
        console.error("Silo Redirect Error:", err);
      }
    };

    enforceSilo();
    return () => { isMounted = false; };
  }, [user, loading, router]);

  // Renders absolutely nothing to the DOM
  return null; 
}
