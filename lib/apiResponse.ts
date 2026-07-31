// lib/apiResponse.ts — Standardised API response helpers
//
// Every API route returns one of these shapes. The shape is
// deterministic so clients can rely on the JSON contract, and the
// error path never leaks server internals (stack traces, SQL, etc.).

import { NextResponse } from "next/server";

export interface ApiOk<T>    { ok: true;  data: T; }
export interface ApiErr      { ok: false; error: string; code?: string; }

export const ok  = <T,>(data: T, init?: ResponseInit) =>
  NextResponse.json<ApiOk<T>>({ ok: true, data }, init);

export const err = (message: string, status: number, code?: string) =>
  NextResponse.json<ApiErr>({ ok: false, error: message, ...(code && { code }) }, { status });

/** 400 — bad input. */
export const badRequest = (msg = "Bad request", code = "BAD_REQUEST") =>
  err(msg, 400, code);

/** 401 — missing or invalid auth. */
export const unauthorized = (msg = "Unauthorized", code = "UNAUTHORIZED") =>
  err(msg, 401, code);

/** 403 — auth is fine but the action is not allowed. */
export const forbidden = (msg = "Forbidden", code = "FORBIDDEN") =>
  err(msg, 403, code);

/** 404 — resource not found. */
export const notFound = (msg = "Not found", code = "NOT_FOUND") =>
  err(msg, 404, code);

/** 409 — conflict (e.g. UTR already used). */
export const conflict = (msg: string, code = "CONFLICT") =>
  err(msg, 409, code);

/** 429 — rate limited. */
export const tooManyRequests = (msg = "Too many requests", retryAfterSec?: number) => {
  const res = err(msg, 429, "RATE_LIMITED");
  if (retryAfterSec) res.headers.set("Retry-After", String(retryAfterSec));
  return res;
};

/** 500 — server error. Never leaks the underlying error to the client. */
export const serverError = (error: unknown, logger?: (msg: string, fields?: object) => void) => {
  const err: any = error;
  if (logger) {
    const e = err instanceof Error ? err : new Error(String(err));
    logger("[api] 500", { message: e.message, stack: e.stack });
  }
  return err("Internal server error", 500, "INTERNAL");
};

/** 503 — service unavailable (DB down, etc.). */
export const serviceUnavailable = (msg = "Service unavailable") =>
  err(msg, 503, "SERVICE_UNAVAILABLE");
