import React from "react";
import { Metadata } from "next";
import ContactClient from "./ContactClient";
import { getBaseUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact Citiviser Support | Venue Assistance",
  description: "Contact Citiviser about venue listings, host quotes, direct UPI booking, or account support.",
  alternates: { canonical: `${getBaseUrl()}/contact` },
};

export default function ContactPage() {
  return <ContactClient />;
}
