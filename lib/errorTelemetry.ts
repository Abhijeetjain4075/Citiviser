import { createHmac } from "node:crypto";

const REDACTIONS: Array<[RegExp, string]> = [
  [/\bBearer\s+[^\s,;]+/gi, "Bearer [REDACTED]"],
  [/\bAuthorization\s*:\s*Bearer\s+\[REDACTED\]/gi, "Authorization: Bearer [REDACTED]"],
  [/\bAuthorization\s*:\s*(?!Bearer\b)[A-Za-z][A-Za-z0-9_-]*\s+[^\s,;]+/gi, "Authorization: [REDACTED]"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_TOKEN]"],
  [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]"],
  [/(?<!\d)(?:\+?91[\s.-]?)?[6-9]\d{9}(?!\d)/g, "[REDACTED_PHONE]"],
  [/\b((?:api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|password|secret)\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi, "$1[REDACTED]"],
];

export function sanitizeTelemetryText(value: string, maxLength: number): string {
  let safe = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ");
  for (const [pattern, replacement] of REDACTIONS) {
    safe = safe.replace(pattern, replacement);
  }
  return safe.slice(0, maxLength);
}

/** Store only a route path. Query strings/fragments may contain session or PII data. */
export function sanitizeTelemetryPath(value: string | null | undefined): string {
  if (!value) return "/";
  try {
    const parsed = new URL(value, "https://citiviser.invalid");
    return sanitizeTelemetryText(parsed.pathname || "/", 300);
  } catch {
    return sanitizeTelemetryText(value.split(/[?#]/, 1)[0] || "/", 300);
  }
}

/** IP attribution is optional; never use an unkeyed low-entropy IP hash. */
export function hashTelemetryIp(ip: string): string | null {
  // Use a dedicated telemetry key; do not cross-use the rate-limit pseudonym key.
  const secret = process.env.ERROR_LOG_IP_HMAC_SECRET;
  if (!secret || !ip.trim() || ip === "unknown") return null;

  return "hmac:" + createHmac("sha256", secret)
    .update("citiviser:error-log-ip:")
    .update(ip.trim())
    .digest("hex")
    .slice(0, 32);
}
