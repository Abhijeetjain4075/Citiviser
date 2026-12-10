import * as SecureStore from "expo-secure-store";

const META_SUFFIX = ".citiviser-meta";
const PART_SUFFIX = ".citiviser-part";
const CODEPOINTS_PER_PART = 400;
const MAX_PARTS = 128;

function splitValue(value: string): string[] {
  const points = Array.from(value);
  const parts: string[] = [];
  for (let index = 0; index < points.length; index += CODEPOINTS_PER_PART) {
    // 400 Unicode code points require at most 1,600 UTF-8 bytes. This keeps
    // each secure-store item below the historical iOS ~2 KB payload limit.
    parts.push(points.slice(index, index + CODEPOINTS_PER_PART).join(""));
  }
  return parts;
}

function parseCount(value: string | null): number | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { version?: unknown; count?: unknown };
    if (parsed.version !== 1 || !Number.isInteger(parsed.count)) return null;
    const count = Number(parsed.count);
    return count >= 0 && count <= MAX_PARTS ? count : null;
  } catch {
    return null;
  }
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const metadata = await SecureStore.getItemAsync(key + META_SUFFIX);
    const count = parseCount(metadata);

    // Read older single-value entries as a migration fallback.
    if (count === null) return SecureStore.getItemAsync(key);

    if (count === 0) return "";
    const chunks = await Promise.all(
      Array.from({ length: count }, (_, index) =>
        SecureStore.getItemAsync(key + PART_SUFFIX + index),
      ),
    );
    if (chunks.some((part) => part === null)) {
      // A partial write is not a valid session. Force re-authentication rather
      // than returning a silently truncated access/refresh token.
      return null;
    }
    return chunks.join("");
  },

  async setItem(key: string, value: string): Promise<void> {
    const parts = splitValue(value);
    if (parts.length > MAX_PARTS) {
      throw new Error("Secure session payload exceeds the supported size.");
    }

    const previousCount = parseCount(
      await SecureStore.getItemAsync(key + META_SUFFIX),
    );

    // Write all chunks first; metadata is the commit marker and is written last.
    await Promise.all(
      parts.map((part, index) =>
        SecureStore.setItemAsync(key + PART_SUFFIX + index, part),
      ),
    );
    await SecureStore.setItemAsync(
      key + META_SUFFIX,
      JSON.stringify({ version: 1, count: parts.length }),
    );

    // Remove stale chunks only after the new metadata is committed.
    if (previousCount !== null && previousCount > parts.length) {
      await Promise.all(
        Array.from({ length: previousCount - parts.length }, (_, index) =>
          SecureStore.deleteItemAsync(key + PART_SUFFIX + (parts.length + index)),
        ),
      );
    }
    await SecureStore.deleteItemAsync(key).catch(() => undefined);
  },

  async removeItem(key: string): Promise<void> {
    const count = parseCount(await SecureStore.getItemAsync(key + META_SUFFIX));
    await SecureStore.deleteItemAsync(key + META_SUFFIX);
    await SecureStore.deleteItemAsync(key);
    if (count !== null && count > 0) {
      await Promise.all(
        Array.from({ length: count }, (_, index) =>
          SecureStore.deleteItemAsync(key + PART_SUFFIX + index),
        ),
      );
    }
  },
};
