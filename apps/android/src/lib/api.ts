const API_BASE_URL = (
  process.env.EXPO_PUBLIC_CITIVISER_API_URL?.trim() ||
  "https://citiviser.vercel.app"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type ApiRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  accessToken?: string | null;
  signal?: AbortSignal;
};

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  if (!path.startsWith("/")) {
    throw new Error("API paths must start with '/'.");
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;

  let response: Response;
  try {
    response = await fetch(API_BASE_URL + path, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch {
    throw new ApiError("Could not reach Citiviser. Check your internet connection.", 0);
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload as { error?: unknown; code?: unknown } | null;
    const message =
      typeof error?.error === "string"
        ? error.error
        : `Citiviser request failed (${response.status}).`;
    const code = typeof error?.code === "string" ? error.code : undefined;
    throw new ApiError(message, response.status, code);
  }

  return payload as T;
}
