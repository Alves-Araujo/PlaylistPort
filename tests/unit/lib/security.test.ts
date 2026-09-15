import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { TokenCipher, createPkcePair, parseEncryptionKey, safeEqual } from "@/lib/crypto";
import { REDACTED, sanitizeForLog } from "@/lib/logger";

describe("TokenCipher", () => {
  const key = randomBytes(32);

  it("round-trips and uses a fresh IV every time", () => {
    const cipher = new TokenCipher(key);
    const first = cipher.encrypt("refresh-token-value");
    const second = cipher.encrypt("refresh-token-value");
    expect(first).not.toBe(second);
    expect(first).not.toContain("refresh-token-value");
    expect(cipher.decrypt(first)).toBe("refresh-token-value");
  });

  it("detects tampering", () => {
    const cipher = new TokenCipher(key);
    const parts = cipher.encrypt("secret").split(":");
    parts[4] = Buffer.from("tampered").toString("base64url");
    expect(() => cipher.decrypt(parts.join(":"))).toThrow();
  });

  it("decrypts values encrypted with a previous key after rotation", () => {
    const oldCipher = new TokenCipher(key);
    const payload = oldCipher.encrypt("token");
    const rotated = new TokenCipher(randomBytes(32), [key]);
    expect(rotated.decrypt(payload)).toBe("token");
    expect(rotated.needsReencryption(payload)).toBe(true);
  });

  it("validates key length", () => {
    expect(() => parseEncryptionKey(Buffer.from("short").toString("base64"))).toThrow();
    expect(parseEncryptionKey(key.toString("base64"))).toHaveLength(32);
  });
});

describe("PKCE", () => {
  it("derives an S256 challenge from the verifier", () => {
    const { verifier, challenge } = createPkcePair();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });

  it("compares secrets safely", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("sanitizeForLog", () => {
  it("redacts tokens and secrets at any depth", () => {
    const output = sanitizeForLog({
      accessToken: "a",
      nested: { refresh_token: "b", headers: { Authorization: "Bearer c" }, client_secret: "d" },
      list: [{ apiKey: "e" }],
      safe: "visible",
    });
    expect(output).toEqual({
      accessToken: REDACTED,
      nested: { refresh_token: REDACTED, headers: { Authorization: REDACTED }, client_secret: REDACTED },
      list: [{ apiKey: REDACTED }],
      safe: "visible",
    });
  });

  it("serializes errors without stack traces", () => {
    const output = sanitizeForLog({ error: Object.assign(new Error("boom"), { code: "X" }) }) as { error: Record<string, unknown> };
    expect(output.error).toMatchObject({ name: "Error", message: "boom", code: "X" });
    expect(output.error).not.toHaveProperty("stack");
  });
});
