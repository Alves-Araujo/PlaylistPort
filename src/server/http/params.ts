import { AppError } from "@/domain/errors";
import { isPlatform, platformFromSlug, type Platform } from "@/domain/platform";

/** Accepts either the enum value (SPOTIFY) or the URL slug (spotify). */
export function parsePlatform(value: string | null | undefined): Platform {
  if (value) {
    if (isPlatform(value.toUpperCase())) return value.toUpperCase() as Platform;
    const fromSlug = platformFromSlug(value);
    if (fromSlug) return fromSlug;
  }
  throw new AppError({ code: "VALIDATION", userMessage: "Plataforma desconhecida." });
}
