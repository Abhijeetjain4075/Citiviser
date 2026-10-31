import HostClient from "./HostClient";
import { generateRankMetadata } from "@/lib/rankEngine";

export const metadata = generateRankMetadata({
  title: "List or Claim a Venue | Citiviser",
  description: "Submit a venue listing or request to claim a property on Citiviser. Listings are reviewed before they appear in the public catalogue.",
  urlPath: "/host",
  keywords: ["list a venue", "claim a venue", "host onboarding", "Citiviser partner"],
});

export default function HostPage() {
  return <HostClient />;
}
