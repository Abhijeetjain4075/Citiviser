import type { Metadata } from "next";
import { getBaseUrl } from "@/lib/site";
import HostClient from "./HostClient";

export const metadata: Metadata = {
  title: "List or Claim a Venue | Citiviser",
  description: "Submit a venue listing or request to claim a property on Citiviser. Listings are reviewed before they appear in the public catalogue.",
  alternates: { canonical: `${getBaseUrl()}/host` },
};

export default function HostPage() {
  return <HostClient />;
}
