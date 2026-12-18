// Logins: a User's link to one Session, capped per User.

import type { Context } from "hono";

import type { AppEnvironment } from "./app-environment";
import { cookieSessionId, newSessionId, setSessionCookie } from "./sessions";

type AppContext = Context<AppEnvironment>;

/** A User as the API shows it. */
export type PublicUser = Readonly<{ id: string; username: string }>;

const MAX_LOGINS_PER_USER = 4;

// Evicting logs that device out; its Session and count stay.
const EVICT_OLDEST_LOGINS = `
  DELETE FROM logins WHERE user_id = ?1 AND session_id NOT IN (
    SELECT session_id FROM logins WHERE user_id = ?1
    ORDER BY (session_id = ?2) DESC, logged_in_at DESC LIMIT ?3)`;

/** Log the User in on a fresh Session, ending the cookie's Login. */
export async function startLogin(context: AppContext, userId: string): Promise<void> {
  const database = context.env.DATABASE;
  const sessionId = newSessionId();
  // One transaction; a missing cookie binds NULL, which matches no Login.
  await database.batch([
    database.prepare("INSERT INTO sessions (session_id) VALUES (?1)").bind(sessionId),
    database.prepare("DELETE FROM logins WHERE session_id = ?1").bind(cookieSessionId(context)),
    database.prepare("INSERT INTO logins (session_id, user_id) VALUES (?1, ?2)").bind(sessionId, userId),
    database.prepare(EVICT_OLDEST_LOGINS).bind(userId, sessionId, MAX_LOGINS_PER_USER),
  ]);
  setSessionCookie(context, sessionId);
}

/** Log the request's Session out; the Session and its count stay. */
export async function deleteLogin(context: AppContext): Promise<void> {
  const statement = context.env.DATABASE.prepare("DELETE FROM logins WHERE session_id = ?1");
  await statement.bind(cookieSessionId(context)).run();
}

/** The User logged in on the request's Session cookie, if any. */
export function loggedInUser(context: AppContext): Promise<PublicUser | null> {
  return context.env.DATABASE.prepare(
    "SELECT users.id, users.username FROM logins JOIN users ON users.id = logins.user_id WHERE logins.session_id = ?1",
  )
    .bind(cookieSessionId(context))
    .first<PublicUser>();
}
