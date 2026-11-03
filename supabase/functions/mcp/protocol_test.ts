import { assert, assertEquals } from "@std/assert";
import {
  addTopLevelSecuritySchemes,
  handleMcpWithOpenAIToolSecuritySchemes,
  transformToolsListBody,
} from "./protocol.ts";

const schemes = [{ type: "oauth2", scopes: ["openid"] }];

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


Deno.test("handler body consumption does not suppress top-level security schemes", async () => {
  const request = new Request("https://example.com/functions/v1/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 12,
      method: "tools/list",
      params: {},
    }),
  });
  const payload = {
    jsonrpc: "2.0",
    id: 12,
    result: {
      tools: [{
        name: "search_venues",
        _meta: { securitySchemes: schemes },
      }],
    },
  };

  const response = await handleMcpWithOpenAIToolSecuritySchemes(
    request,
    async (handlerRequest) => {
      await handlerRequest.json(); // The MCP handler consumes its own clone.
      return new Response(
        `event: message\\ndata: ${JSON.stringify(payload)}\\n\\n`,
        { headers: { "content-type": "text/event-stream" } },
      );
    },
  );

  assertEquals(request.bodyUsed, false);
  const dataLine = (await response.text()).split("\\n").find((line) =>
    line.startsWith("data:")
  );
  assert(dataLine);
  const transformed = JSON.parse(dataLine.slice(5));
  assertEquals(
    transformed.result.tools[0].securitySchemes,
    schemes,
  );
});

Deno.test("non-tools/list handler responses are returned without body rewriting", async () => {
  const request = new Request("https://example.com/functions/v1/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: { name: "get_my_inquiries", arguments: { limit: 2 } },
    }),
  });
  const original = JSON.stringify({
    jsonrpc: "2.0",
    id: 13,
    result: { content: [{ type: "text", text: "denied" }] },
  });

  const response = await handleMcpWithOpenAIToolSecuritySchemes(
    request,
    async (handlerRequest) => {
      await handlerRequest.json();
      return new Response(original, {
        headers: { "content-type": "application/json" },
      });
    },
  );

  assertEquals(await response.text(), original);
  assertEquals(request.bodyUsed, false);
});
