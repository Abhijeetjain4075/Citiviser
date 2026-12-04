import HostClient from "./HostClient";
import { generateRankMetadata } from "@/lib/rankEngine";

export const metadata = generateRankMetadata({
  title: "List or Claim a Venue | Citiviser",
  description: "Submit a venue listing or request to claim a property on Citiviser. Listings are reviewed before they appear in the public catalogue.",
  urlPath: "/host",
  type: "website",
});

// The portal reads `searchParams` (claimId) inside a Suspense boundary. When
// this route was statically prerendered, that boundary bailed out to its
// spinner, so the HTML shipped to crawlers had no heading and no copy at all —
// a sitemap URL with an empty document. Rendering per request puts the
// acquisition landing (its h1 and body copy) in the server HTML.
export const dynamic = "force-dynamic";

export default function HostPage() {
  return <HostClient />;
}
