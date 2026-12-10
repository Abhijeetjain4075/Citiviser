"use server";

import { headers } from "next/headers";
import { getOptionalCaller } from "@/lib/auth";
import { submitLeadForCaller, type SubmitLeadPayload } from "@/lib/leadService";

export type { SubmitLeadPayload } from "@/lib/leadService";

export async function submitLead(payload: SubmitLeadPayload) {
  const caller = await getOptionalCaller();
  const requestHeaders = await headers();
  return submitLeadForCaller(payload, caller, requestHeaders);
}
