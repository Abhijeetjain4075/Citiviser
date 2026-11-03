type JsonRecord = Record<string, unknown>;

const MAX_MCP_REQUEST_BYTES = 64 * 1024;
const MAX_TOOLS_LIST_RESPONSE_BYTES = 1_000_000;
const MAX_SSE_LINE_BYTES = 1_000_000;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

/**
 * Inspect a bounded copy of a Streamable HTTP request before it enters
 * Supabase middleware. The cloned stream is fully consumed here, so no
 * unread tee branch is retained while the MCP handler performs work.
 */
export async function inspectJsonRpcRequest(
  request: Request,
  maxBytes = MAX_MCP_REQUEST_BYTES,
): Promise<{ method: string | null; tooLarge: boolean }> {
  if (request.method !== "POST" || !request.body) {
    return { method: null, tooLarge: false };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredLength = Number(contentLength);
    if (
      Number.isFinite(declaredLength) &&
      declaredLength >= 0 &&
      declaredLength > maxBytes
    ) {
      // Rejecting the request must cancel the original upload stream as well;
      // otherwise a large or never-ending body can continue consuming resources.
      if (request.body) void request.body.cancel().catch(() => {});
      return { method: null, tooLarge: true };
    }
  }

  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    const body = request.clone().body;
    if (!body) return { method: null, tooLarge: false };
    reader = body.getReader();
  } catch {
    return { method: null, tooLarge: false };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        // Request.clone() tees the upload. Cancel both tee branches; cancelling
        // only the inspected branch can leave the original source pulling data.
        const cancellations: Promise<unknown>[] = [reader.cancel()];
        if (request.body) cancellations.push(request.body.cancel());
        void Promise.allSettled(cancellations);
        return { method: null, tooLarge: true };
      }
      chunks.push(value);
    }
  } catch {
    return { method: null, tooLarge: false };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The stream may already have been cancelled after the size limit.
    }
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    const method = asRecord(parsed)?.method;
    return {
      method: typeof method === "string" ? method : null,
      tooLarge: false,
    };
  } catch {
    return { method: null, tooLarge: false };
  }
}

/**
 * MCP SDK v2.4 exposes arbitrary tool metadata through _meta.
 * ChatGPT also consumes securitySchemes at the top level of each tools/list
 * descriptor. Mirror the registered scheme into that extension without
 * changing any other tools/list fields or tool-call payloads.
 */
export function addTopLevelSecuritySchemes(payload: unknown): {
  value: unknown;
  changed: boolean;
} {
  const envelope = asRecord(payload);
  const result = asRecord(envelope?.result);
  if (!envelope || !result || !Array.isArray(result.tools)) {
    return { value: payload, changed: false };
  }

  let changed = false;
  const tools = result.tools.map((candidate) => {
    const tool = asRecord(candidate);
    if (!tool || tool.securitySchemes !== undefined) return candidate;

    const metadata = asRecord(tool._meta);
    const schemes = metadata?.securitySchemes;
    if (!Array.isArray(schemes) || schemes.length === 0) return candidate;

    changed = true;
    return { ...tool, securitySchemes: schemes };
  });

  if (!changed) return { value: payload, changed: false };
  return {
    value: { ...envelope, result: { ...result, tools } },
    changed: true,
  };
}

function transformSseDataLine(line: string): string {
  if (!line.startsWith("data:")) return line;
  const json = line.slice("data:".length).trimStart();
  try {
    const parsed: unknown = JSON.parse(json);
    const transformed = addTopLevelSecuritySchemes(parsed);
    return transformed.changed
      ? "data: " + JSON.stringify(transformed.value)
      : line;
  } catch {
    return line;
  }
}

export function transformToolsListBody(
  body: string,
  contentType: string,
): string {
  if (contentType.toLowerCase().includes("text/event-stream")) {
    return body.split(/\r?\n/).map(transformSseDataLine).join("\n");
  }

  try {
    const parsed: unknown = JSON.parse(body);
    const transformed = addTopLevelSecuritySchemes(parsed);
    return transformed.changed ? JSON.stringify(transformed.value) : body;
  } catch {
    return body;
  }
}

/**
 * Apply the compatibility extension only after the outer request wrapper has
 * identified tools/list. The body is small and bounded by MCP tool count.
 */
async function readResponseTextWithinLimit(
  response: Response,
  maxBytes: number,
): Promise<string | null> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (Number.isFinite(length) && length > maxBytes) return null;
  }

  let clone: Response;
  try {
    clone = response.clone();
  } catch {
    return null;
  }

  if (!clone.body) return "";
  const reader = clone.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        // Do not wait for cancellation of the response clone's tee branch.
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The reader may already have been cancelled after exceeding the cap.
    }
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function transformSseResponse(response: Response): Response {
  if (!response.body) return response;

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let pending = "";
  let passthrough = false;

  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        const decoded = decoder.decode(chunk, { stream: true });
        if (passthrough) {
          if (decoded) controller.enqueue(encoder.encode(decoded));
          return;
        }

        pending += decoded;
        let newline = pending.indexOf("\n");
        while (newline !== -1) {
          const rawLine = pending.slice(0, newline);
          const hasCarriageReturn = rawLine.endsWith("\r");
          const line = hasCarriageReturn ? rawLine.slice(0, -1) : rawLine;
          // Enforce the limit even when an oversized line and LF arrive in the
          // same upstream chunk. Never JSON.parse/re-serialize oversized lines.
          if (
            line.length > MAX_SSE_LINE_BYTES ||
            encoder.encode(line).byteLength > MAX_SSE_LINE_BYTES
          ) {
            controller.enqueue(
              encoder.encode(rawLine + (hasCarriageReturn ? "\r" : "") + "\n"),
            );
            const remainder = pending.slice(newline + 1);
            let offset = 0;
            while (offset < remainder.length) {
              let end = Math.min(offset + 64 * 1024, remainder.length);
              if (end < remainder.length) {
                const lastCodeUnit = remainder.charCodeAt(end - 1);
                const nextCodeUnit = remainder.charCodeAt(end);
                const endsWithHighSurrogate =
                  lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff;
                const startsWithLowSurrogate =
                  nextCodeUnit >= 0xdc00 && nextCodeUnit <= 0xdfff;
                if (endsWithHighSurrogate && startsWithLowSurrogate) {
                  end -= 1;
                }
              }
              controller.enqueue(encoder.encode(remainder.slice(offset, end)));
              offset = end;
            }
            pending = "";
            passthrough = true;
            return;
          }
          const transformed = transformSseDataLine(line);
          controller.enqueue(
            encoder.encode(
              transformed + (hasCarriageReturn ? "\r" : "") + "\n",
            ),
          );
          pending = pending.slice(newline + 1);
          newline = pending.indexOf("\n");
        }

        // A pathological single SSE line must not grow without bound. Once
        // encountered, pass the remainder of this stream through unchanged.
        if (
          pending.length > MAX_SSE_LINE_BYTES ||
          encoder.encode(pending).byteLength > MAX_SSE_LINE_BYTES
        ) {
          controller.enqueue(encoder.encode(pending));
          pending = "";
          passthrough = true;
        }
      },
      flush(controller) {
        const tail = decoder.decode();
        if (passthrough) {
          if (tail) controller.enqueue(encoder.encode(tail));
          return;
        }
        pending += tail;
        if (pending) {
          controller.enqueue(encoder.encode(transformSseDataLine(pending)));
        }
      },
    }),
  );

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");
  headers.delete("content-md5");

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Apply the ChatGPT tools/list compatibility extension without buffering
 * long-lived Streamable HTTP responses. SSE stays streaming and is transformed
 * one bounded line at a time; JSON responses are buffered only under a strict
 * byte limit.
 */
export async function addOpenAIToolSecuritySchemes(
  response: Response,
): Promise<Response> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.toLowerCase().includes("text/event-stream")) {
    return transformSseResponse(response);
  }
  if (!contentType.toLowerCase().includes("application/json")) {
    return response;
  }

  const body = await readResponseTextWithinLimit(
    response,
    MAX_TOOLS_LIST_RESPONSE_BYTES,
  );
  if (body === null) return response;

  const transformed = transformToolsListBody(body, contentType);
  if (transformed === body) return response;

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");
  headers.delete("content-md5");

  return new Response(transformed, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const MCP_CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers":
    "authorization, apikey, content-type, accept, x-client-info, x-supabase-api-version, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers":
    "WWW-Authenticate, MCP-Session-Id, MCP-Protocol-Version",
  "access-control-max-age": "600",
};

function withMcpCorsHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(MCP_CORS_HEADERS)) {
    headers.set(name, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function mcpPreflightResponse(): Response {
  return withMcpCorsHeaders(new Response(null, { status: 204 }));
}

function requestTooLargeResponse(): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32600,
        message: "MCP request body exceeds the 65536-byte limit.",
      },
    }),
    {
      status: 413,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers":
          "authorization, apikey, content-type, accept, x-client-info, x-supabase-api-version, mcp-session-id, mcp-protocol-version, last-event-id",
      },
    },
  );
}

/**
 * This wrapper must sit outside Supabase's middleware pipeline. The pipeline
 * may inspect/consume a request body before the application handler runs.
 * Read and fully consume a bounded clone first, then dispatch the untouched
 * original request. Only tools/list responses get the ChatGPT transform.
 */
export async function dispatchWithOpenAIToolSecuritySchemes(
  request: Request,
  dispatch: (request: Request) => Promise<Response>,
): Promise<Response> {
  // Handle browser preflight before OAuth middleware; this endpoint uses bearer
  // headers, not cookies, so wildcard origin does not grant credentialed access.
  if (request.method === "OPTIONS") return mcpPreflightResponse();

  const inspection = await inspectJsonRpcRequest(request);
  if (inspection.tooLarge) {
    return withMcpCorsHeaders(requestTooLargeResponse());
  }

  const response = await dispatch(request);
  const compatibleResponse = inspection.method === "tools/list"
    ? await addOpenAIToolSecuritySchemes(response)
    : response;

  return withMcpCorsHeaders(compatibleResponse);
}
