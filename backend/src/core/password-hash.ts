// Argon2id password hashes in the PHC text form argon2-cffi writes.

import plainModule from "argon2id/dist/no-simd.wasm";
import simdModule from "argon2id/dist/simd.wasm";
import setupWasm from "argon2id/lib/setup.js";

import { decodeBase64, encodeBase64 } from "./encoding";

type Hasher = Awaited<ReturnType<typeof setupWasm>>;
type Cost = Readonly<{ memorySize: number; passes: number; parallelism: number }>;

const COST: Cost = { memorySize: 65536, passes: 3, parallelism: 4 };
const TAG_BYTES = 32;
const HASH_FORMAT = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/** Salt length for a new hash, in bytes. */
export const SALT_BYTES = 16;

const instantiate = async (module: WebAssembly.Module, imports: WebAssembly.Imports) => ({
  instance: await WebAssembly.instantiate(module, imports),
});

// Each instance holds 65 MB; an isolate has room for one.
const shared: { hasher?: Promise<Hasher> } = {};
const loadHasher = (): Promise<Hasher> => {
  shared.hasher ??= setupWasm(
    (imports) => instantiate(simdModule, imports),
    (imports) => instantiate(plainModule, imports),
  );
  return shared.hasher;
};

const digest = async (password: string, salt: Uint8Array, cost: Cost, tagLength: number) => {
  const hasher = await loadHasher();
  return hasher({ password: new TextEncoder().encode(password), salt, tagLength, ...cost });
};

/** Hash a password with argon2id under a caller-made salt. */
export async function hashPassword(password: string, salt: Uint8Array): Promise<string> {
  const tag = await digest(password, salt, COST, TAG_BYTES);
  const cost = `m=${COST.memorySize},t=${COST.passes},p=${COST.parallelism}`;
  return `$argon2id$v=19$${cost}$${encodeBase64(salt)}$${encodeBase64(tag)}`;
}

/** Spend one hash's time on an unknown User, then fail. */
export async function failAfterHashTime(password: string): Promise<false> {
  await digest(password, new Uint8Array(SALT_BYTES), COST, TAG_BYTES);
  return false;
}

// Compares every byte, so timing shows nothing about the match.
const bytesEqual = (left: Uint8Array, right: Uint8Array): boolean => {
  const difference = left.reduce(
    (found, byte, index) => found | (byte ^ (right[index] ?? 0)),
    left.length ^ right.length,
  );
  return difference === 0;
};

/** True when the password matches the stored argon2id hash. */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = HASH_FORMAT.exec(storedHash);
  if (parts === null) {
    throw new Error("stored password hash is not argon2id version 19");
  }
  const [memorySize, passes, parallelism, salt = "", tag = ""] = parts.slice(1);
  const cost = { memorySize: Number(memorySize), passes: Number(passes), parallelism: Number(parallelism) };
  const expected = decodeBase64(tag);
  const actual = await digest(password, decodeBase64(salt), cost, expected.length);
  return bytesEqual(actual, expected);
}
