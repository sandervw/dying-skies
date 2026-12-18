// Codecs for Seeds, Tags, hashes, and the hex secret.

const BASE64URL_TEXT = /^[A-Za-z0-9_-]*$/;
const HEX_TEXT = /^([0-9a-fA-F]{2})+$/;

const bytesFromBinary = (binary: string): Uint8Array =>
  Uint8Array.from(binary, (character) => character.charCodeAt(0));

/** Base64-encode bytes without padding. */
export function encodeBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/=+$/, "");
}

/** Base64-decode unpadded text. */
export function decodeBase64(text: string): Uint8Array {
  return bytesFromBinary(atob(text));
}

/** Base64url-encode bytes without padding. */
export function encodeBase64Url(bytes: Uint8Array): string {
  return encodeBase64(bytes).replaceAll("+", "-").replaceAll("/", "_");
}

/** Base64url-decode text; null when it is not base64url. */
export function decodeBase64Url(text: string): Uint8Array | null {
  const isDecodable = BASE64URL_TEXT.test(text) && text.length % 4 !== 1;
  if (!isDecodable) {
    return null;
  }
  return decodeBase64(text.replaceAll("-", "+").replaceAll("_", "/"));
}

/** Decode hex text; throws when it is not whole hex bytes. */
export function decodeHex(text: string): Uint8Array {
  if (!HEX_TEXT.test(text)) {
    throw new Error(`expected whole hex bytes, got ${text.length} other characters`);
  }
  return Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}
