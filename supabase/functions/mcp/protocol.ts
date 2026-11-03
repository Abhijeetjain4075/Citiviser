type JsonRecord = Record<string, unknown>;

const MAX_MCP_REQUEST_BYTES = 64 * 1024;
const MAX_TOOLS_LIST_RESPONSE_BYTES = 1_000_000;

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
        // Do not await cancellation of one tee branch: its promise can remain
        // pending until the untouched request branch is consumed downstream.
        void reader.cancel().catch(() => {});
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
export async function addOpenAIToolSecuritySchemes(
  response: Response,
): Promise<Response> {
  const contentType = response.headers.get("content-type") ?? "";
  if (
    !contentType.toLowerCase().includes("application/json") &&
    !contentType.toLowerCase().includes("text/event-stream")
  ) {
    return response;
  }

  const body = await response.clone().text();
  if (body.length > MAX_TOOLS_LIST_RESPONSE_BYTES) return response;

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
  const inspection = await inspectJsonRpcRequest(request);
  if (inspection.tooLarge) return requestTooLargeResponse();

  const response = await dispatch(request);
  if (inspection.method !== "tools/list") return response;

  return addOpenAIToolSecuritySchemes(response);
}
