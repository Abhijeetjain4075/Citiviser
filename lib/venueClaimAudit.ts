/**
 * Resolve the request-time email snapshot for a venue claim.
 *
 * A claimant email is usable only when exactly one immutable audit event
 * matches the exact claim request ID, claimant UID, and venue ID. This prevents
 * stale profile data or an unrelated audit row from enabling ownership review.
 */
export interface ClaimRequestAuditIdentity {
  id: string;
  venueId: string;
  claimantUid: string | null;
}

export interface ClaimRequestAuditEvent {
  actorUid: string | null;
  actorEmail: string | null;
  targetId: string;
  metadata: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function buildClaimRequestEmailMap(
  requests: readonly ClaimRequestAuditIdentity[],
  events: readonly ClaimRequestAuditEvent[],
): Map<string, string> {
  const requestById = new Map(requests.map((request) => [request.id, request]));
  const matchedEvents = new Map<string, ClaimRequestAuditEvent[]>();

  for (const event of events) {
    if (!isRecord(event.metadata)) continue;
    const requestId = event.metadata.requestId;
    if (typeof requestId !== "string") continue;

    const request = requestById.get(requestId);
    if (
      !request ||
      !request.claimantUid ||
      event.actorUid !== request.claimantUid ||
      event.targetId !== request.venueId
    ) {
      continue;
    }

    const rows = matchedEvents.get(requestId) ?? [];
    rows.push(event);
    matchedEvents.set(requestId, rows);
  }

  const emails = new Map<string, string>();
  for (const [requestId, rows] of matchedEvents) {
    // Ambiguous or duplicated audit events fail closed, even when one of the
    // rows happens to contain a plausible address.
    if (rows.length !== 1) continue;
    const email = rows[0].actorEmail?.trim().toLowerCase();
    if (email) emails.set(requestId, email);
  }

  return emails;
}
