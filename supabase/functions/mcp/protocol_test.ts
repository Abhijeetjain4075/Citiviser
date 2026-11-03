import { assert, assertEquals } from "@std/assert";
import {
  addTopLevelSecuritySchemes,
  dispatchWithOpenAIToolSecuritySchemes,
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
