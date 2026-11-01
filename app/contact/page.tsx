import ContactClient from "./ContactClient";
import { generateRankMetadata } from "@/lib/rankEngine";

export const metadata = generateRankMetadata({
  title: "Contact Citiviser Support | Venue Assistance",
  description: "Contact Citiviser about venue listings, host quotes, direct UPI booking, or account support.",
  urlPath: "/contact",
  type: "website",
});

export default function ContactPage() {
  return <ContactClient />;
}
