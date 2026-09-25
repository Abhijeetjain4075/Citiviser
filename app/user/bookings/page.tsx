// app/user/bookings/page.tsx — retired duplicate of /guest.
// Server-side redirect kills the orphaned ledger at the HTTP layer
// (previously a client router.replace that still served 200 + full UI).
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function UserBookingsRedirect() {
  redirect("/guest");
}
