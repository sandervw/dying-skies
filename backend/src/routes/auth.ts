// Signup, login, logout, the current User, and the Password rules.

import { Hono } from "hono";
import { z } from "zod";

import type { AppEnvironment } from "../app-environment";
import { SALT_BYTES, hashPassword, verifyPassword } from "../core/password-hash";
import { allRulesPass, checkPassword, riddleAt } from "../core/password-rules";
import { refuse } from "../errors";
import { deleteLogin, loggedInUser, startLogin } from "../logins";
import { limitPerAddress, readBody } from "../request-guards";

const MAX_PASSWORD_CHARACTERS = 127;

// An unknown username spends the same argon2 time on this hash.
const TIMING_GUARD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$Mwh6zRJhqcbHsKvTqp/tsg$YE4fWJeVwMSNoft3g4w4JpeU9l5fFcF+DDsVPAVBA9o";

const characterCount = (text: string): number => [...text].length;

const username = z
  .string()
  .trim()
  .refine((text) => characterCount(text) >= 3 && characterCount(text) <= 64);
const password = z.string().refine((text) => characterCount(text) <= MAX_PASSWORD_CHARACTERS);

const signupBody = z.object({ username, password, riddle_id: z.string() });
const loginBody = z.object({ username, password });
const checkBody = z.object({ password, riddle_id: z.string() });

/** The /api/auth routes. */
export const authRoutes = new Hono<AppEnvironment>();

authRoutes.get("/signup-riddle", (context) => {
  // The answers stay on the server.
  const riddle = riddleAt(Math.random());
  return context.json({ riddle_id: riddle.id, text: riddle.text });
});

authRoutes.post("/password/check", limitPerAddress("SIXTY_PER_MINUTE"), async (context) => {
  const body = await readBody(context.req.raw, checkBody);
  if (body === null) {
    return refuse(context, 422, "malformed_request");
  }
  return context.json({ rules: checkPassword(body.password, body.riddle_id) });
});

authRoutes.post("/signup", limitPerAddress("TEN_PER_MINUTE"), async (context) => {
  const body = await readBody(context.req.raw, signupBody);
  if (body === null) {
    return refuse(context, 422, "malformed_request");
  }
  const rules = checkPassword(body.password, body.riddle_id);
  if (!allRulesPass(rules)) {
    return context.json({ error: "weak_password", code: "weak_password", rules }, 422);
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const created = await context.env.DATABASE.prepare(
    "INSERT INTO users (id, username, password_hash) VALUES (?1, ?2, ?3) ON CONFLICT (username) DO NOTHING RETURNING id",
  )
    .bind(crypto.randomUUID(), body.username, await hashPassword(body.password, salt))
    .first<{ id: string }>();
  if (created === null) {
    return refuse(context, 409, "username_taken");
  }
  await startLogin(context, created.id);
  return context.json({ id: created.id, username: body.username });
});

authRoutes.post("/login", limitPerAddress("TEN_PER_MINUTE"), async (context) => {
  const body = await readBody(context.req.raw, loginBody);
  if (body === null) {
    return refuse(context, 422, "malformed_request");
  }
  const user = await context.env.DATABASE.prepare("SELECT id, password_hash FROM users WHERE username = ?1")
    .bind(body.username)
    .first<{ id: string; password_hash: string }>();
  const isVerified = await verifyPassword(body.password, user?.password_hash ?? TIMING_GUARD_HASH);
  if (user === null || !isVerified) {
    return refuse(context, 401, "invalid_credentials");
  }
  await startLogin(context, user.id);
  return context.json({ id: user.id, username: body.username });
});

authRoutes.post("/logout", async (context) => {
  await deleteLogin(context);
  return context.json({ status: "logged_out" });
});

authRoutes.get("/me", async (context) => {
  const user = await loggedInUser(context);
  return user === null ? refuse(context, 401, "not_authenticated") : context.json(user);
});
