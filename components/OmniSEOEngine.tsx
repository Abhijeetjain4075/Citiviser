import React from "react";
import { 
  generateOrganizationSchema, 
  generateWebSiteSchema,
  compressPayload
} from "@/lib/rankEngine";

/**
 * OmniSEOEngine: Place this strictly inside the <body> or <head> of your root layout.tsx.
 * It establishes the core Entity parameters for Citiviser across the entire domain.
 */
export default function OmniSEOEngine() {
  // 1. Pull the God-Level Schemas directly from your Rank Engine
  const rawOrganization = generateOrganizationSchema();
  const rawWebSite = generateWebSiteSchema();

  // 2. Omega-Secure Compression: Strips all undefined/null fields before rendering
  const cleanOrganization = compressPayload(rawOrganization);
  const cleanWebSite = compressPayload(rawWebSite);

  return (
    <>
      {/* Invisible Schema Injections for AI, Googlebot, and LLMs */}
      {cleanOrganization && (
        <script 
          type="application/ld+json" 
          dangerouslySetInnerHTML={{ __html: JSON.stringify(cleanOrganization) }} 
        />
      )}
      {cleanWebSite && (
        <script 
          type="application/ld+json" 
          dangerouslySetInnerHTML={{ __html: JSON.stringify(cleanWebSite) }} 
        />
      )}
      
      {/* Internal System State Tracker */}
      <meta name="citiviser-omni-matrix" content="active-ssr-integrated" />
    </>
  );
}

