import "server-only";
import { createPublicKey, verify, type KeyObject } from "node:crypto";

/** DER prefix of an Ed25519 SubjectPublicKeyInfo; the 32 raw key bytes follow it. */
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

let cached: { hex: string; key: KeyObject } | null = null;

function publicKey(hex: string): KeyObject {
  if (cached?.hex === hex) return cached.key;
  const key = createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(hex, "hex")]), format: "der", type: "spki" });
  cached = { hex, key };
  return key;
}

/** Requests older (or further in the future) than this are refused, so a captured request can't be replayed later. */
const MAX_SKEW_S = 5 * 60;

/**
 * Discord signs every interaction: Ed25519 over (timestamp + raw body) with the
 * app's key. Anything that doesn't verify is rejected before the body is even parsed.
 */
export function verifyDiscordRequest(rawBody: string, signatureHex: string | null, timestamp: string | null, publicKeyHex: string): boolean {
  if (!signatureHex || !timestamp || !/^[0-9a-f]{128}$/i.test(signatureHex) || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_SKEW_S) return false;
  try {
    return verify(null, Buffer.from(timestamp + rawBody, "utf8"), publicKey(publicKeyHex), Buffer.from(signatureHex, "hex"));
  } catch {
    return false;
  }
}
