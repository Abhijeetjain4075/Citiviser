import { describe, expect, it } from "vitest";
import { readJsonWithinLimit } from "@/lib/requestBody";

describe("readJsonWithinLimit", () => {
  it("parses valid bounded JSON", async () => {
    const req = new Request("https://local.test", { method: "POST", body: JSON.stringify({ ok: true }) });
    await expect(readJsonWithinLimit(req, 100)).resolves.toEqual({ ok: true, value: { ok: true } });
  });

  it("rejects malformed JSON", async () => {
    const req = new Request("https://local.test", { method: "POST", body: "{" });
    await expect(readJsonWithinLimit(req, 100)).resolves.toEqual({ ok: false, status: 400 });
  });

  it("rejects an oversized declared content length before reading", async () => {
    const req = new Request("https://local.test", { method: "POST", headers: { "content-length": "101" }, body: "{}" });
    await expect(readJsonWithinLimit(req, 100)).resolves.toEqual({ ok: false, status: 413 });
  });

  it("rejects an oversized chunked body", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"data":"'));
        controller.enqueue(new Uint8Array(100).fill(97));
        controller.enqueue(new TextEncoder().encode('"}'));
        controller.close();
      },
    });
    const req = new Request("https://local.test", { method: "POST", body, duplex: "half" } as RequestInit);
    await expect(readJsonWithinLimit(req, 50)).resolves.toEqual({ ok: false, status: 413 });
  });
});
