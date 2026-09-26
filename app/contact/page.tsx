import React from "react";
import { Metadata } from "next";
import ContactClient from "./ContactClient";

export const metadata: Metadata = {
  title: "Contact Citiviser Support | Venue Assistance",
  description: "Get in touch with the Citiviser support team — replies within 2 hours on business days — for 0% commission venue bookings, host listings, and UPI payments.",
};

export default function ContactPage() {
  return <ContactClient />;
}

