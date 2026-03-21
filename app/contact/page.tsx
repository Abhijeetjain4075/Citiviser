import React from "react";
import { Metadata } from "next";
import ContactClient from "./ContactClient";

export const metadata: Metadata = {
  title: "Contact Citiviser Support | 24/7 Venue Assistance",
  description: "Get in touch with the Citiviser support team. We are available 24/7 to help you with your 0% commission venue bookings, host listings, and UPI payments.",
};

export default function ContactPage() {
  return <ContactClient />;
}

