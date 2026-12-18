// HMAC-derived Seeds and Tags.

import { decodeHex, encodeBase64Url } from "./core/encoding";

const COUNT_BYTES = 8;

/** One issued Star on the wire: a Token and its Tag. */
export type IssuedStar = Readonly<{ seed: string; tag: string }>;

/** Import the hex SEED_HMAC_SECRET as an HMAC-SHA256 key. */
export function importSeedKey(hexSecret: string): Promise<CryptoKey> {
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  return crypto.subtle.importKey("raw", decodeHex(hexSecret), algorithm, false, ["sign", "verify"]);
}

const sign = async (key: CryptoKey, message: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.sign("HMAC", key, message));

// The Seed is HMAC(secret, session id || eight-byte Issuance count).
const issueStar = async (key: CryptoKey, sessionId: string, issuanceCount: number): Promise<IssuedStar> => {
  const sessionBytes = new TextEncoder().encode(sessionId);
  const message = new Uint8Array(sessionBytes.length + COUNT_BYTES);
  message.set(sessionBytes);
  new DataView(message.buffer).setBigUint64(sessionBytes.length, BigInt(issuanceCount));
  const seed = await sign(key, message);
  return { seed: encodeBase64Url(seed), tag: encodeBase64Url(await sign(key, seed)) };
};

/** Issue one Star per Issuance count, starting at firstCount. */
export function issueStars(key: CryptoKey, sessionId: string, firstCount: number, count: number): Promise<IssuedStar[]> {
  const issuanceCounts = Array.from({ length: count }, (_, offset) => firstCount + offset);
  return Promise.all(issuanceCounts.map((issuanceCount) => issueStar(key, sessionId, issuanceCount)));
}

/** True when the Tag proves the backend issued the Seed. */
export function verifyTag(key: CryptoKey, seed: Uint8Array, tag: Uint8Array): Promise<boolean> {
  return crypto.subtle.verify("HMAC", key, tag, seed);
}
