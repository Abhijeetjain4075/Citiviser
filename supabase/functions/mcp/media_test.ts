import { assert, assertEquals } from "@std/assert";
import { fetchMcpVenueImage, isAllowedMcpVenueImageUrl } from "./media.ts";

const CLOUDINARY_URL =
  "https://res.cloudinary.com/citiviser/image/upload/v1/venue.png";

Deno.test("MCP image URL allowlist rejects non-Cloudinary and non-HTTPS origins", () => {
  assert(isAllowedMcpVenueImageUrl(CLOUDINARY_URL));
  assert(isAllowedMcpVenueImageUrl(CLOUDINARY_URL + "?quality=auto"));
  for (
    const value of [
      "http://res.cloudinary.com/a.png",
      "https://evil.example/res.cloudinary.com/a.png",
      "https://res.cloudinary.com.evil.example/a.png",
      "https://res.cloudinary.com:444/a.png",
      "https://user:pass@res.cloudinary.com/a.png",
      "https://127.0.0.1/a.png",
      "data:image/png;base64,AAAA",
      "",
      "x".repeat(2049),
    ]
  ) {
    assertEquals(isAllowedMcpVenueImageUrl(value), false, value.slice(0, 80));
  }
});

Deno.test("MCP image fetch returns a verified PNG as a native image payload", async () => {
  const png = Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    0x00,
    0x00,
    0x00,
    0x0d,
    0x49,
    0x48,
    0x44,
    0x52,
  ]);
  const fetchImpl: typeof fetch = () =>
    Promise.resolve(
      new Response(png, {
        status: 200,
        headers: {
          "content-type": "image/png",
          "content-length": String(png.length),
        },
      }),
    );
  const image = await fetchMcpVenueImage(CLOUDINARY_URL, fetchImpl);
  assert(image);
  assertEquals(image.mimeType, "image/png");
  assertEquals(image.data, btoa(String.fromCharCode(...png)));
  assertEquals(image.url, CLOUDINARY_URL);
});

Deno.test("MCP image fetch rejects redirected or non-image responses", async () => {
  const redirected: typeof fetch = () =>
    Promise.resolve(
      new Response(null, {
        status: 302,
        headers: { location: "https://attacker.example/payload.png" },
      }),
    );
  assertEquals(await fetchMcpVenueImage(CLOUDINARY_URL, redirected), null);

  const html: typeof fetch = () =>
    Promise.resolve(
      new Response("<html>no</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );
  assertEquals(await fetchMcpVenueImage(CLOUDINARY_URL, html), null);
});

Deno.test("MCP image fetch rejects signature mismatch and oversized payloads", async () => {
  const mismatch: typeof fetch = () =>
    Promise.resolve(
      new Response(
        new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
        { status: 200, headers: { "content-type": "image/png" } },
      ),
    );
  assertEquals(await fetchMcpVenueImage(CLOUDINARY_URL, mismatch), null);

  const tooLarge: typeof fetch = () =>
    Promise.resolve(
      new Response(null, {
        status: 200,
        headers: {
          "content-type": "image/png",
          "content-length": String(300 * 1024),
        },
      }),
    );
  assertEquals(await fetchMcpVenueImage(CLOUDINARY_URL, tooLarge), null);
});
