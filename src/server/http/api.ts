import { NextResponse, type NextRequest } from "next/server";
import { z, ZodError } from "zod";
import { AppError, PlatformError, toAppError } from "@/domain/errors";
import type { ApiErrorBody } from "@/lib/api-types";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/logger";
import { browserOrigin } from "./origin";

// Validation messages in Brazilian Portuguese.
z.config(z.locales.ptBR());

export function ok<T>(data: T, init?: ResponseInit): NextResponse<{ data: T }> {
  return NextResponse.json({ data }, init);
}

export function errorResponse(error: unknown): NextResponse<ApiErrorBody> {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION",
          message: error.issues[0]?.message ?? "Algumas informações enviadas são inválidas.",
          issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
      { status: 400 },
    );
  }

  const appError = toAppError(error);
  if (appError.code === "INTERNAL" || appError.httpStatus >= 500) {
    logEvent("api.error", { error, code: appError.code }, "error");
  }
  const headers = new Headers();
  if (error instanceof PlatformError && error.retryAfterMs) headers.set("Retry-After", String(Math.ceil(error.retryAfterMs / 1000)));

  const safeDetails = appError.code === "INTERNAL" ? undefined : appError.details;
  return NextResponse.json(
    { error: { code: appError.code, message: appError.userMessage, details: safeDetails } },
    { status: appError.httpStatus, headers },
  );
}

/**
 * Defense in depth against CSRF for state-changing requests: session cookies are SameSite=Lax,
 * and additionally the Origin header must match the app URL.
 */
function assertSameOrigin(request: NextRequest): void {
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.get("origin");
  if (!origin) return; // non-browser clients
  const allowed = new URL(getEnv().APP_URL).origin;
  if (origin !== allowed && origin !== browserOrigin(request)) {
    throw new AppError({ code: "FORBIDDEN", message: `Cross-origin request from ${origin} rejected.` });
  }
}

export function withApi<Context>(handler: (request: NextRequest, context: Context) => Promise<Response>) {
  return async (request: NextRequest, context: Context): Promise<Response> => {
    try {
      assertSameOrigin(request);
      return await handler(request, context);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function readJson(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError({ code: "VALIDATION", userMessage: "O corpo da requisição precisa ser um JSON válido." });
  }
}
