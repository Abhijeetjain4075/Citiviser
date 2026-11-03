type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

/**
 * MCP SDK v2.4 exposes arbitrary tool metadata through the _meta field.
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
 * Limit the compatibility transform to tools/list. Other MCP responses, HTTP
 * headers and transport behavior are left untouched. Only the small tool-list
 * response is buffered; Citiviser currently has four tools.
 */
export async function addOpenAIToolSecuritySchemes(
  request: Request,
  response: Response,
): Promise<Response> {
  if (request.method !== "POST") return response;

  let rpcRequest: unknown;
  try {
    rpcRequest = await request.clone().json();
  } catch {
    return response;
  }
  if (asRecord(rpcRequest)?.method !== "tools/list") return response;

  const contentType = response.headers.get("content-type") ?? "";
  if (
    !contentType.toLowerCase().includes("application/json") &&
    !contentType.toLowerCase().includes("text/event-stream")
  ) {
    return response;
  }

  const body = await response.clone().text();
  if (body.length > 1_000_000) return response;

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


/**
 * Clone the JSON-RPC request before dispatching it to the MCP handler.
 * The handler consumes the request body; inspecting that same Request after
 * dispatch makes Request.clone() throw and silently skips ChatGPT's required
 * top-level tools/list securitySchemes compatibility transform.
 */
export async function dispatchWithOpenAIToolSecuritySchemes(
  request: Request,
  dispatch: (request: Request) => Promise<Response>,
): Promise<Response> {
  const compatibilityRequest = request.clone();
  const response = await dispatch(request);
  return addOpenAIToolSecuritySchemes(compatibilityRequest, response);
}
