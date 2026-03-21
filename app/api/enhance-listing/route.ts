import { NextRequest, NextResponse } from "next/server";
import { enhanceVenueListing } from "@/lib/groq";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const result = await enhanceVenueListing(body);
  return NextResponse.json(result);
}

