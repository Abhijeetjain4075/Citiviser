/**
 * Parse a successful Cloudinary upload response and enforce its expected URL.
 * Client-side validation is not an upload security boundary; the unsigned
 * preset must still enforce allowed formats, size, folder and overwrite policy.
 */
export function parseCloudinarySecureUrl(responseText: string, cloudName: string | undefined): string {
  // Runtime environment variables can be absent despite TypeScript's non-null
  // assertion at a call site. RegExp.test(undefined) coerces it to the literal
  // string "undefined", so validate the type before applying the allowlist.
  if (typeof cloudName !== "string" || !/^[A-Za-z0-9_-]+$/.test(cloudName)) {
    throw new Error("Cloudinary cloud name is not configured correctly.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(responseText) as unknown;
  } catch {
    throw new Error("Cloudinary returned invalid JSON.");
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Cloudinary returned an invalid upload response.");
  }

  const secureUrl = (payload as Record<string, unknown>).secure_url;
  if (typeof secureUrl !== "string" || secureUrl.length === 0 || secureUrl.length > 2048) {
    throw new Error("Cloudinary response did not include a valid secure URL.");
  }

  let url: URL;
  try {
    url = new URL(secureUrl);
  } catch {
    throw new Error("Cloudinary response included an invalid URL.");
  }

  const expectedPrefix = `/${cloudName}/image/upload/`;
  if (
    url.protocol !== "https:" ||
    url.hostname !== "res.cloudinary.com" ||
    url.username !== "" ||
    url.password !== "" ||
    url.port !== "" ||
    !url.pathname.startsWith(expectedPrefix)
  ) {
    throw new Error("Cloudinary response URL did not match the expected HTTPS image endpoint.");
  }

  return url.toString();
}
