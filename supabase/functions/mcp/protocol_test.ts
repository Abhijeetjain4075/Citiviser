import { assert, assertEquals } from "@std/assert";
import {
  addOpenAIToolSecuritySchemes,
  addTopLevelSecuritySchemes,
  dispatchWithOpenAIToolSecuritySchemes,
  inspectJsonRpcRequest,
  transformToolsListBody,
} from "./protocol.ts";

const schemes = [{ type: "oauth2", scopes: ["openid", "offline_access"] }];

Deno.test("tools/list mirrors OAuth security schemes to the top-level descriptor", () => {
  const input = {
    jsonrpc: "2.0",
    id: 7,
    result: {
      tools: [
        {
          name: "search_venues",
          _meta: { securitySchemes: schemes, custom: "preserved" },
        },
      ],
    },
  };

  const transformed = addTopLevelSecuritySchemes(input);
  assert(transformed.changed);
  const value = transformed.value as typeof input & {
    result: {
      tools: Array<
        { securitySchemes?: typeof schemes; _meta: { custom: string } }
      >;
    };
  };
  const firstTool = value.result.tools[0];
  assert(firstTool);
  assertEquals(firstTool.securitySchemes, schemes);
  assertEquals(firstTool._meta.custom, "preserved");
});

Deno.test("tools/list does not overwrite an explicit top-level security scheme", () => {
  const explicit = [{ type: "noauth" }];
  const input = {
    jsonrpc: "2.0",
    id: 8,
    result: {
      tools: [
        {
          name: "public_tool",
          securitySchemes: explicit,
          _meta: { securitySchemes: schemes },
        },
      ],
    },
  };

  const transformed = addTopLevelSecuritySchemes(input);
  assertEquals(transformed.changed, false);
  assertEquals(transformed.value, input);
});

Deno.test("non-tools/list JSON-RPC responses are unchanged", () => {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 9,
    result: { content: [{ type: "text", text: "ok" }] },
  });
  assertEquals(transformToolsListBody(body, "application/json"), body);
});

Deno.test("JSON tools/list response receives the top-level security scheme", () => {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 10,
    result: {
      tools: [{
        name: "get_my_inquiries",
        _meta: { securitySchemes: schemes },
      }],
    },
  });
  const transformed = JSON.parse(
    transformToolsListBody(body, "application/json"),
  );
  assertEquals(transformed.result.tools[0].securitySchemes, schemes);
});

Deno.test("SSE tools/list response receives the top-level security scheme", () => {
  const payload = {
    jsonrpc: "2.0",
    id: 11,
    result: {
      tools: [{
        name: "get_my_inquiries",
        _meta: { securitySchemes: schemes },
      }],
    },
  };
  const body = `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
  const transformed = transformToolsListBody(body, "text/event-stream");
  const dataLine = transformed.split("\n").find((line) =>
    line.startsWith("data:")
  );
  assert(dataLine);
  const parsed = JSON.parse(dataLine.slice(5));
  assertEquals(parsed.result.tools[0].securitySchemes, schemes);
});

Deno.test("malformed and unrelated SSE frames are left unchanged", () => {
  const body = "event: ping\ndata: not-json\n\n";
  assertEquals(transformToolsListBody(body, "text/event-stream"), body);
});

Deno.test("dispatch preserves tools/list metadata when MCP handler consumes the request body", async () => {
  const payload = {
    jsonrpc: "2.0",
    id: 12,
    method: "tools/list",
    params: {},
  };
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(payload),
  });
  const originalResponse = {
    jsonrpc: "2.0",
    id: 12,
    result: {
      tools: [{
        name: "search_venues",
        _meta: { securitySchemes: schemes },
      }],
    },
  };

  let handlerConsumedBody = false;
  const response = await dispatchWithOpenAIToolSecuritySchemes(
    request,
    async (handlerRequest) => {
      await handlerRequest.json();
      handlerConsumedBody = handlerRequest.bodyUsed;
      return new Response(
        `event: message\ndata: ${JSON.stringify(originalResponse)}\n\n`,
        { headers: { "content-type": "text/event-stream" } },
      );
    },
  );

  assert(handlerConsumedBody);
  const text = await response.text();
  const dataLine = text.split("\n").find((line) => line.startsWith("data:"));
  assert(dataLine);
  const parsed = JSON.parse(dataLine.slice(5));
  assertEquals(parsed.result.tools[0].securitySchemes, schemes);
});

Deno.test("dispatch leaves non-tools/list requests unchanged after body consumption", async () => {
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: { name: "search_venues", arguments: {} },
    }),
  });
  const payload = JSON.stringify({
    jsonrpc: "2.0",
    id: 13,
    result: { content: [{ type: "text", text: "unauthorized" }] },
  });

  const response = await dispatchWithOpenAIToolSecuritySchemes(
    request,
    async (handlerRequest) => {
      await handlerRequest.json();
      return new Response(payload, {
        headers: { "content-type": "application/json" },
      });
    },
  );

  assertEquals(await response.text(), payload);
});

Deno.test("outer dispatcher captures tools/list before middleware consumes the request", async () => {
  const payload = {
    jsonrpc: "2.0",
    id: 14,
    method: "tools/list",
    params: {},
  };
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(payload),
  });
  const originalResponse = {
    jsonrpc: "2.0",
    id: 14,
    result: {
      tools: [{
        name: "search_venues",
        _meta: { securitySchemes: schemes },
      }],
    },
  };

  let middlewareConsumedBody = false;
  const response = await dispatchWithOpenAIToolSecuritySchemes(
    request,
    async (pipelineRequest) => {
      await pipelineRequest.clone().json();
      await pipelineRequest.json();
      middlewareConsumedBody = pipelineRequest.bodyUsed;
      return new Response(
        "event: message\ndata: " + JSON.stringify(originalResponse) + "\n\n",
        { headers: { "content-type": "text/event-stream" } },
      );
    },
  );

  assert(middlewareConsumedBody);
  const dataLine = (await response.text()).split("\n").find((line) =>
    line.startsWith("data:")
  );
  assert(dataLine);
  const parsed = JSON.parse(dataLine.slice(5));
  assertEquals(parsed.result.tools[0].securitySchemes, schemes);
});

Deno.test("request inspector enforces the streamed MCP request-size limit", async () => {
  const oversized = new Request(
    "https://citiviser.example/functions/v1/mcp",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 15,
        method: "tools/call",
        params: { padding: "x".repeat(70 * 1024) },
      }),
    },
  );
  const inspection = await inspectJsonRpcRequest(oversized);
  assertEquals(inspection.tooLarge, true);
  assertEquals(inspection.method, null);
});

Deno.test("oversized requests are rejected before the middleware pipeline runs", async () => {
  const oversized = new Request(
    "https://citiviser.example/functions/v1/mcp",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 16,
        method: "tools/call",
        params: { padding: "x".repeat(70 * 1024) },
      }),
    },
  );
  let dispatched = false;
  const response = await dispatchWithOpenAIToolSecuritySchemes(
    oversized,
    () => {
      dispatched = true;
      return Promise.resolve(new Response("unexpected"));
    },
  );

  assertEquals(response.status, 413);
  assertEquals(dispatched, false);
  assertEquals(
    response.headers.get("access-control-allow-origin"),
    "*",
  );
});

Deno.test("request inspector captures valid JSON-RPC methods without consuming the original", async () => {
  const payload = {
    jsonrpc: "2.0",
    id: 17,
    method: "tools/list",
    params: {},
  };
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

  const inspection = await inspectJsonRpcRequest(request);
  assertEquals(inspection.method, "tools/list");
  assertEquals(inspection.tooLarge, false);
  assertEquals(request.bodyUsed, false);
  assertEquals(await request.json(), payload);
});

Deno.test("request inspector fails closed on malformed JSON without mutating the original", async () => {
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-json",
  });

  const inspection = await inspectJsonRpcRequest(request);
  assertEquals(inspection.method, null);
  assertEquals(inspection.tooLarge, false);
  assertEquals(request.bodyUsed, false);
});

Deno.test("request inspector leaves GET and bodyless requests alone", async () => {
  const getRequest = new Request("https://citiviser.example/functions/v1/mcp");
  const getInspection = await inspectJsonRpcRequest(getRequest);
  assertEquals(getInspection.method, null);
  assertEquals(getInspection.tooLarge, false);

  const optionsRequest = new Request(
    "https://citiviser.example/functions/v1/mcp",
    { method: "OPTIONS" },
  );
  const optionsInspection = await inspectJsonRpcRequest(optionsRequest);
  assertEquals(optionsInspection.method, null);
  assertEquals(optionsInspection.tooLarge, false);
});

Deno.test("tools/list SSE responses stream before the server closes the connection", async () => {
  const payload = {
    jsonrpc: "2.0",
    id: 18,
    result: {
      tools: [{
        name: "search_venues",
        _meta: { securitySchemes: schemes },
      }],
    },
  };
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode(
          "event: message\ndata: " + JSON.stringify(payload) + "\n\n",
        ),
      );
      // Deliberately keep the source stream open to model long-lived SSE.
    },
  });
  const response = new Response(source, {
    headers: { "content-type": "text/event-stream" },
  });
  const transformed = await addOpenAIToolSecuritySchemes(response);
  const reader = transformed.body?.getReader();
  assert(reader);

  let output = "";
  let dataLine: string | undefined;
  for (let index = 0; index < 4 && !dataLine; index += 1) {
    const chunk = await reader.read();
    assertEquals(chunk.done, false);
    output += new TextDecoder().decode(chunk.value);
    dataLine = output.split("\n").find((line) => line.startsWith("data:"));
  }
  assert(dataLine);
  const parsed = JSON.parse(dataLine.slice(5));
  assertEquals(parsed.result.tools[0].securitySchemes, schemes);
  await reader.cancel();
});

Deno.test(
  "oversized JSON tools/list responses are returned without rewriting",
  async () => {
    const payload = JSON.stringify({
      jsonrpc: "2.0",
      id: 19,
      result: {
        tools: [{
          name: "search_venues",
          _meta: { securitySchemes: schemes },
        }],
      },
    });
    const response = new Response(payload, {
      headers: {
        "content-type": "application/json",
        "content-length": String(1_000_001),
      },
    });
    const result = await addOpenAIToolSecuritySchemes(response);
    assertEquals(result, response);
  },
);

Deno.test("complete oversized SSE data lines bypass JSON parsing and rewriting", async () => {
  const payload = {
    jsonrpc: "2.0",
    id: 20,
    result: {
      tools: [{
        name: "search_venues",
        _meta: { securitySchemes: schemes },
        padding: "x".repeat(1_000_100),
      }],
    },
  };
  const original = "data: " + JSON.stringify(payload) + "\n\n";
  const response = new Response(original, {
    headers: { "content-type": "text/event-stream" },
  });
  const transformed = await addOpenAIToolSecuritySchemes(response);
  assertEquals(await transformed.text(), original);
});

Deno.test("content-length rejection cancels the original request body", async () => {
  let sourceCancelled = false;
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("{}"));
    },
    cancel() {
      sourceCancelled = true;
    },
  });
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-length": String(70 * 1024),
    },
    body: source,
  });

  const inspection = await inspectJsonRpcRequest(request);
  assertEquals(inspection.tooLarge, true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assertEquals(sourceCancelled, true);
});

Deno.test("streamed request rejection cancels both cloned upload branches", async () => {
  let sourceCancelled = false;
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 21,
            method: "tools/call",
            params: { padding: "x".repeat(70 * 1024) },
          }),
        ),
      );
    },
    cancel() {
      sourceCancelled = true;
    },
  });
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: source,
  });

  const inspection = await inspectJsonRpcRequest(request);
  assertEquals(inspection.tooLarge, true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assertEquals(sourceCancelled, true);
});


Deno.test("OPTIONS preflight returns safe MCP CORS metadata without invoking OAuth middleware", async () => {
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "OPTIONS",
    headers: {
      origin: "https://chatgpt.com",
      "access-control-request-method": "POST",
      "access-control-request-headers":
        "authorization,content-type,mcp-session-id,mcp-protocol-version",
    },
  });
  let dispatched = false;
  const response = await dispatchWithOpenAIToolSecuritySchemes(
    request,
    () => {
      dispatched = true;
      return Promise.resolve(new Response("unexpected"));
    },
  );

  assertEquals(response.status, 204);
  assertEquals(dispatched, false);
  assertEquals(response.headers.get("access-control-allow-origin"), "*");
  assertEquals(
    response.headers.get("access-control-allow-methods"),
    "GET, POST, DELETE, OPTIONS",
  );
  assertEquals(
    response.headers.get("access-control-expose-headers"),
    "WWW-Authenticate, MCP-Session-Id, MCP-Protocol-Version",
  );
  assertEquals(await response.text(), "");
});

Deno.test("normal MCP responses include CORS headers while preserving auth challenges", async () => {
  const request = new Request("https://citiviser.example/functions/v1/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 22,
      method: "tools/call",
      params: { name: "get_my_inquiries", arguments: {} },
    }),
  });
  const response = await dispatchWithOpenAIToolSecuritySchemes(
    request,
    async (handlerRequest) => {
      await handlerRequest.json();
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 22,
          result: {
            _meta: {
              "mcp/www_authenticate": [
                "Bearer resource_metadata=https://example.test/meta",
              ],
            },
            isError: true,
          },
        }),
        { headers: { "content-type": "application/json" } },
      );
    },
  );

  assertEquals(response.headers.get("access-control-allow-origin"), "*");
  assertEquals(
    response.headers.get("access-control-expose-headers"),
    "WWW-Authenticate, MCP-Session-Id, MCP-Protocol-Version",
  );
  assert((await response.text()).includes("mcp/www_authenticate"));
});


Deno.test(
  "oversized SSE passthrough preserves UTF-8 surrogate pairs at chunk boundaries",
  async () => {
    const oversizedLine = "data: " + "x".repeat(1_000_100);
    const remainder = "x".repeat(64 * 1024 - 1) + "😀" + "tail";
    const original = oversizedLine + "\n" + remainder + "\n";
    const response = new Response(original, {
      headers: { "content-type": "text/event-stream" },
    });

    const transformed = await addOpenAIToolSecuritySchemes(response);
    assertEquals(await transformed.text(), original);
  },
);
