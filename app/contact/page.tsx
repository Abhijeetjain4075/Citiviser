import React from "react";
import ContactClient from "./ContactClient";
import { generateRankMetadata } from "@/lib/rankEngine";

export const metadata = generateRankMetadata({
  title: "Contact Citiviser Support | Venue Assistance",
  description: "Contact Citiviser about venue listings, host quotes, direct UPI coordination, privacy requests or account support.",
  urlPath: "/contact",
  keywords: ["contact Citiviser", "booking support", "host assistance", "privacy requests"],
});

export default function ContactPage() {
  return <ContactClient />;
}
