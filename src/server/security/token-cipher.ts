import { TokenCipher, parseEncryptionKey } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

let cipher: TokenCipher | undefined;

export function getTokenCipher(): TokenCipher {
  if (!cipher) {
    const env = getEnv();
    const previous = (env.TOKEN_ENCRYPTION_KEY_PREVIOUS ?? "")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean)
      .map(parseEncryptionKey);
    cipher = new TokenCipher(parseEncryptionKey(env.TOKEN_ENCRYPTION_KEY), previous);
  }
  return cipher;
}
