import type { Platform } from "./platform";

export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "AUTH_EXPIRED"
  | "REAUTH_REQUIRED"
  | "RATE_LIMITED"
  | "QUOTA_EXCEEDED"
  | "UNAVAILABLE"
  | "BAD_REQUEST"
  | "UNSUPPORTED"
  | "INTERNAL";

const HTTP_STATUS: Record<AppErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  CONFLICT: 409,
  AUTH_EXPIRED: 401,
  REAUTH_REQUIRED: 409,
  RATE_LIMITED: 429,
  QUOTA_EXCEEDED: 429,
  UNAVAILABLE: 503,
  BAD_REQUEST: 400,
  UNSUPPORTED: 422,
  INTERNAL: 500,
};

const USER_MESSAGES: Record<AppErrorCode, string> = {
  UNAUTHENTICATED: "Entre na sua conta para continuar.",
  FORBIDDEN: "Você não tem permissão para fazer isso.",
  NOT_FOUND: "Não encontramos o que você procurava.",
  VALIDATION: "Algumas informações enviadas são inválidas.",
  CONFLICT: "Esta ação conflita com o estado atual. Atualize a página e tente novamente.",
  AUTH_EXPIRED: "Sua sessão com esta plataforma expirou. Vamos tentar renová-la automaticamente.",
  REAUTH_REQUIRED: "Reconecte esta plataforma — a autorização não é mais válida.",
  RATE_LIMITED: "A plataforma está limitando as requisições agora. Vamos tentar de novo automaticamente.",
  QUOTA_EXCEEDED: "A cota diária da API desta plataforma acabou. O trabalho continua automaticamente quando ela for renovada.",
  UNAVAILABLE: "A plataforma está temporariamente indisponível. Vamos tentar de novo automaticamente.",
  BAD_REQUEST: "A plataforma recusou a solicitação.",
  UNSUPPORTED: "Esta operação não é suportada pela plataforma.",
  INTERNAL: "Algo deu errado do nosso lado.",
};

export function userMessageFor(code: AppErrorCode): string {
  return USER_MESSAGES[code];
}

export interface AppErrorOptions {
  code: AppErrorCode;
  message?: string;
  userMessage?: string;
  details?: Record<string, unknown>;
  cause?: unknown;
}

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly userMessage: string;
  readonly details?: Record<string, unknown>;

  constructor(options: AppErrorOptions) {
    super(options.message ?? USER_MESSAGES[options.code], { cause: options.cause });
    this.name = "AppError";
    this.code = options.code;
    this.userMessage = options.userMessage ?? USER_MESSAGES[options.code];
    this.details = options.details;
  }

  get httpStatus(): number {
    return HTTP_STATUS[this.code];
  }
}

export interface PlatformErrorOptions extends AppErrorOptions {
  platform: Platform;
  status?: number;
  /** Platform specific reason (e.g. YouTube "quotaExceeded"). */
  reason?: string;
  retryAfterMs?: number;
}

export class PlatformError extends AppError {
  readonly platform: Platform;
  readonly status?: number;
  readonly reason?: string;
  readonly retryAfterMs?: number;

  constructor(options: PlatformErrorOptions) {
    super(options);
    this.name = "PlatformError";
    this.platform = options.platform;
    this.status = options.status;
    this.reason = options.reason;
    this.retryAfterMs = options.retryAfterMs;
  }

  /** Transient failures that are worth retrying with backoff. */
  get retryable(): boolean {
    return this.code === "RATE_LIMITED" || this.code === "UNAVAILABLE";
  }
}

export class QuotaExceededError extends PlatformError {
  readonly resetAt: Date;
  readonly bucket: string;

  constructor(options: Omit<PlatformErrorOptions, "code"> & { resetAt: Date; bucket: string }) {
    super({ ...options, code: "QUOTA_EXCEEDED" });
    this.name = "QuotaExceededError";
    this.resetAt = options.resetAt;
    this.bucket = options.bucket;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function isPlatformError(error: unknown): error is PlatformError {
  return error instanceof PlatformError;
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError({
    code: "INTERNAL",
    message: error instanceof Error ? error.message : String(error),
    cause: error,
  });
}

/** Errors that must stop a whole job instead of only the current track. */
export function isJobFatal(error: unknown): boolean {
  if (!(error instanceof AppError)) return false;
  return (
    error.code === "QUOTA_EXCEEDED" ||
    error.code === "REAUTH_REQUIRED" ||
    error.code === "AUTH_EXPIRED" ||
    error.code === "RATE_LIMITED" ||
    error.code === "UNAVAILABLE"
  );
}
