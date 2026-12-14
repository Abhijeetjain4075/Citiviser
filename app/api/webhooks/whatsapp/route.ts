import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

function verifySignature(rawBody: string, signature: string | null, appSecret: string): boolean {
  if (!signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
  const suppliedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return suppliedBuffer.length === expectedBuffer.length && timingSafeEqual(suppliedBuffer, expectedBuffer);
}

type WhatsAppMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
};

function extractMessages(payload: unknown): WhatsAppMessage[] {
  if (!payload || typeof payload !== "object") return [];
  const entries = (payload as { entry?: unknown }).entry;
  if (!Array.isArray(entries)) return [];
  const messages: WhatsAppMessage[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const changes = (entry as { changes?: unknown }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: { messages?: unknown } })?.value;
      if (Array.isArray(value?.messages)) messages.push(...value.messages as WhatsAppMessage[]);
    }
  }
  return messages;
}

function messageText(message: WhatsAppMessage): string | null {
  const value = message.text?.body
    ?? message.button?.text
    ?? message.interactive?.button_reply?.title
    ?? message.interactive?.list_reply?.title;
  return typeof value === "string" ? value.slice(0, 4000) : null;
}

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;

  if (!expectedToken || mode !== "subscribe" || !token || token !== expectedToken || !challenge) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: NextRequest) {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  }
  if (!verifySignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const messages = extractMessages(payload).filter(
    (message) => typeof message.id === "string" && typeof message.from === "string" && messageText(message) !== null,
  );
  if (messages.length === 0) return NextResponse.json({ received: true, stored: 0 });

  try {
    const rows = messages.map((message) => ({
      wa_message_id: message.id!,
      from_phone: message.from!,
      message_type: message.type ?? "unknown",
      message_text: messageText(message)!,
      provider_timestamp: message.timestamp && Number.isFinite(Number(message.timestamp))\n        ? new Date(Number(message.timestamp) * 1000).toISOString()\n        : null,
      status: "needs_review",
    }));
    const { error } = await getSupabaseServer()
      .from("whatsapp_inbox")
      .upsert(rows, { onConflict: "wa_message_id", ignoreDuplicates: true });
    if (error) throw error;
    // Deliberately no AI call and no outbound send: strict zero-spend mode.
    // AI drafting and replies remain disabled until separately configured and approved.
    return NextResponse.json({ received: true, stored: rows.length });
  } catch (error) {
    console.error("[whatsapp-webhook] Inbox persistence failed", error);
    return NextResponse.json({ error: "Could not persist inbound messages." }, { status: 500 });
  }
}
