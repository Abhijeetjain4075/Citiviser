// lib/logPrivacy.ts — stable correlation without raw identifiers.
//
// A Supabase UID is a persistent person identifier. Logs must not carry it,
// an email, a phone number or a token. When two log lines must be tied
// together, use correlationId(): a non-reversible digest that is stable for one
// value within this deployment.
//
// It is NOT authentication evidence and cannot be used to look a user up. The
// operator reconciliation procedure joins records inside the database instead.

export function correlationId(value: string | null | undefined): string {
  const input = (value ?? "").trim();
  if (!input) return "anon";
  let a = 0x811c9dc5; // FNV-1a 32-bit
  let b = 0xc2b2ae35; // second independent 32-bit seed
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
  }
  return `id_${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}
