import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createCloudinarySignature, normalizeCloudinaryFolder } from "@/lib/cloudinaryServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  try {
    await requireAuth();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400, headers: NO_STORE });
  }

  const folder = normalizeCloudinaryFolder((body as { folder?: unknown } | null)?.folder);
  if (!folder) {
    return NextResponse.json({ error: "A valid upload folder is required." }, { status: 400, headers: NO_STORE });
  }

  const signature = createCloudinarySignature(folder);
  if (!signature) {
    return NextResponse.json(
      { error: "Image upload is not configured." },
      { status: 503, headers: NO_STORE },
    );
  }

  return NextResponse.json(signature, { headers: NO_STORE });
}
