"use client";

import type { ApiErrorBody } from "./api-types";

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

interface ApiRequestInit extends Omit<RequestInit, "body"> {
  json?: unknown;
}

/** Fetches `{ data }` envelopes from the PlaylistPort API and throws user-friendly errors. */
export async function apiFetch<T>(url: string, init: ApiRequestInit = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: { Accept: "application/json", ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiClientError("Can't reach the server. Check your connection.", "NETWORK", 0);
  }

  const body = (await response.json().catch(() => null)) as ({ data: T } & Partial<ApiErrorBody>) | null;
  if (!response.ok || !body || body.error) {
    const error = body?.error;
    throw new ApiClientError(error?.message ?? "Something went wrong.", error?.code ?? "INTERNAL", response.status, error?.details);
  }
  return body.data;
}
