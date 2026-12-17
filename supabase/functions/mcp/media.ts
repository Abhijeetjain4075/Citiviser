export type McpVenueImage = {
  url: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  data: string;
};

const MAX_IMAGE_BYTES = 256 * 1024;
const FETCH_TIMEOUT_MS = 8_000;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

/** Cloudinary is the only permitted remote image origin for MCP image fetches. */
export function isAllowedMcpVenueImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "res.cloudinary.com" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      url.hash === "";
  } catch {
    return false;
  }
}

function matchesImageSignature(
  bytes: Uint8Array,
  mimeType: McpVenueImage["mimeType"],
): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 &&
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return bytes.length >= signature.length &&
      signature.every((value, index) => bytes[index] === value);
  }
  return bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)),
    );
  }
  return btoa(binary);
}

/**
 * Fetch a small image for MCP's native image content block. Never follows
 * redirects, never fetches arbitrary origins, and enforces a streaming limit
 * even when Content-Length is absent or false.
 */
export async function fetchMcpVenueImage(
  value: string,
  fetchImpl: typeof fetch = fetch,
): Promise<McpVenueImage | null> {
  if (!isAllowedMcpVenueImageUrl(value)) return null;

  try {
    const response = await fetchImpl(value, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { accept: "image/jpeg,image/png,image/webp" },
    });
    if (!response.ok || response.status !== 200 || response.redirected) {
      await response.body?.cancel().catch(() => {});
      return null;
    }

    const responseHeaders = new Headers(response.headers);
    const contentType = (
      (responseHeaders?.get?.("content-type") ?? "").split(";", 1)[0] ?? ""
    )
      .trim()
      .toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    const contentLength = responseHeaders?.get?.("content-length");
    if (
      contentLength !== null &&
      contentLength !== undefined &&
      Number(contentLength) > MAX_IMAGE_BYTES
    ) {
      await response.body?.cancel().catch(() => {});
      return null;
    }

    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        if (!chunk) continue;
        totalBytes += chunk.byteLength;
        if (totalBytes > MAX_IMAGE_BYTES) {
          await reader.cancel().catch(() => {});
          return null;
        }
        chunks.push(chunk);
      }
    } finally {
      reader.releaseLock();
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const mimeType = contentType as McpVenueImage["mimeType"];
    if (!matchesImageSignature(bytes, mimeType)) return null;

    return { url: value, mimeType, data: encodeBase64(bytes) };
  } catch {
    return null;
  }
}
