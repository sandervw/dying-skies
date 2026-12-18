// Star issuance, and saving, destroying, and listing Skies.

import { Hono } from "hono";
import { z } from "zod";

import type { AppEnvironment } from "../app-environment";
import { decodeBase64Url, encodeBase64Url } from "../core/encoding";
import { refuse } from "../errors";
import { loggedInUser } from "../logins";
import { limitPerAddress, readBody } from "../request-guards";
import { importSeedKey, issueStars, verifyTag } from "../seeds";
import { reserveIssuance, sessionFor } from "../sessions";

const SEED_BYTES = 32;
const MAX_BATCH = 105;

const batchBody = z.object({ count: z.int().min(1).max(MAX_BATCH) });
const saveBody = z.object({ seed: z.string(), tag: z.string() });
const destroyBody = z.object({ seed: z.string() });

// A Seed is exactly 32 bytes of base64url.
const decodeSeed = (token: string): Uint8Array | null => {
  const seed = decodeBase64Url(token);
  return seed?.length === SEED_BYTES ? seed : null;
};

/** The /api/stars routes. */
export const starRoutes = new Hono<AppEnvironment>();

// The limit check runs first, so a 429 never creates a Session.
starRoutes.post("/batch", limitPerAddress("SIXTY_PER_MINUTE"), async (context) => {
  const body = await readBody(context.req.raw, batchBody);
  if (body === null) {
    return refuse(context, 422, "malformed_request");
  }
  const sessionId = await sessionFor(context);
  const firstCount = await reserveIssuance(context.env.DATABASE, sessionId, body.count);
  const key = await importSeedKey(context.env.SEED_HMAC_SECRET);
  return context.json({ stars: await issueStars(key, sessionId, firstCount, body.count) });
});

starRoutes.post("/save", async (context) => {
  const user = await loggedInUser(context);
  if (user === null) {
    return refuse(context, 401, "not_authenticated");
  }
  const body = await readBody(context.req.raw, saveBody);
  if (body === null) {
    return refuse(context, 422, "malformed_request");
  }
  const seed = decodeSeed(body.seed);
  const tag = decodeBase64Url(body.tag);
  if (seed === null || tag === null) {
    return refuse(context, 400, "malformed_input");
  }
  const key = await importSeedKey(context.env.SEED_HMAC_SECRET);
  if (!(await verifyTag(key, seed, tag))) {
    return refuse(context, 403, "invalid_tag");
  }
  const database = context.env.DATABASE;
  const saved = await database
    .prepare("INSERT INTO saved_stars (seed, owner_id) VALUES (?1, ?2) ON CONFLICT (seed) DO NOTHING RETURNING owner_id")
    .bind(seed, user.id)
    .first();
  if (saved !== null) {
    return context.json({ status: "saved" });
  }
  const destroyedAt = await database
    .prepare("SELECT destroyed_at FROM saved_stars WHERE seed = ?1")
    .bind(seed)
    .first<string | null>("destroyed_at");
  return refuse(context, 409, destroyedAt === null ? "already_saved" : "already_destroyed");
});

starRoutes.post("/destroy", async (context) => {
  const user = await loggedInUser(context);
  if (user === null) {
    return refuse(context, 401, "not_authenticated");
  }
  const body = await readBody(context.req.raw, destroyBody);
  if (body === null) {
    return refuse(context, 422, "malformed_request");
  }
  const seed = decodeSeed(body.seed);
  if (seed === null) {
    return refuse(context, 400, "malformed_input");
  }
  // Only the caller's own, still Saved Sky matches.
  const destroyed = await context.env.DATABASE.prepare(
    "UPDATE saved_stars SET destroyed_at = strftime('%Y-%m-%dT%H:%M:%f000Z', 'now') " +
      "WHERE seed = ?1 AND owner_id = ?2 AND destroyed_at IS NULL RETURNING owner_id",
  )
    .bind(seed, user.id)
    .first();
  return destroyed === null ? refuse(context, 404, "not_saved") : context.json({ status: "destroyed" });
});

starRoutes.get("/mine", async (context) => {
  const user = await loggedInUser(context);
  if (user === null) {
    return refuse(context, 401, "not_authenticated");
  }
  // rowid breaks ties between Skies Saved in one millisecond.
  const saved = await context.env.DATABASE.prepare(
    "SELECT seed, saved_at FROM saved_stars WHERE owner_id = ?1 AND destroyed_at IS NULL ORDER BY saved_at DESC, rowid DESC",
  )
    .bind(user.id)
    .all<{ seed: number[]; saved_at: string }>();
  const stars = saved.results.map((star) => ({
    seed: encodeBase64Url(Uint8Array.from(star.seed)),
    saved_at: star.saved_at,
  }));
  return context.json({ stars });
});
