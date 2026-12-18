// Sessions: a browser's anonymous identity and its Issuance count.

import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";

import type { AppEnvironment } from "./app-environment";
import { encodeBase64Url } from "./core/encoding";
import { isLocalHost } from "./hosts";

type AppContext = Context<AppEnvironment>;

const SESSION_COOKIE = "session_id";
const SESSION_ID_BYTES = 24;
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** The Session id the request's cookie names, if any. */
export function cookieSessionId(context: AppContext): string | null {
  return getCookie(context, SESSION_COOKIE) ?? null;
}

/** A new, unguessable Session id. */
export function newSessionId(): string {
  return encodeBase64Url(crypto.getRandomValues(new Uint8Array(SESSION_ID_BYTES)));
}

/** Set the Session cookie for one year. */
export function setSessionCookie(context: AppContext, sessionId: string): void {
  setCookie(context, SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "Lax",
    // Local hosts are plain http.
    secure: !isLocalHost(context.req.url),
    maxAge: ONE_YEAR_SECONDS,
    path: "/",
  });
}

/** The caller's Session id; a new Session when the cookie is unknown. */
export async function sessionFor(context: AppContext): Promise<string> {
  const database = context.env.DATABASE;
  const known = await database
    .prepare("SELECT session_id FROM sessions WHERE session_id = ?1")
    .bind(cookieSessionId(context))
    .first<{ session_id: string }>();
  if (known !== null) {
    return known.session_id;
  }
  // Never adopt an unknown cookie; a reused id would repeat Seeds.
  const sessionId = newSessionId();
  await database.prepare("INSERT INTO sessions (session_id) VALUES (?1)").bind(sessionId).run();
  setSessionCookie(context, sessionId);
  return sessionId;
}

/** Raise a Session's Issuance count; return the first count used. */
export async function reserveIssuance(database: D1Database, sessionId: string, count: number): Promise<number> {
  const raised = await database
    .prepare("UPDATE sessions SET counter = counter + ?1 WHERE session_id = ?2 RETURNING counter")
    .bind(count, sessionId)
    .first<{ counter: number }>();
  if (raised === null) {
    throw new Error(`session ${sessionId} vanished before its Issuance count rose`);
  }
  return raised.counter - count;
}
