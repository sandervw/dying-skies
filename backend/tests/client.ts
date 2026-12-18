// A browser-like test client: one address, one cookie jar.

import { env as environment } from "cloudflare:workers";

import riddles from "../src/core/words/riddles.json";
import { app } from "../src/index";

/** A Star as the Batch route returns it. */
export type Star = { seed: string; tag: string };

const randomPart = (): string => crypto.randomUUID().slice(0, 12);

/** A username no other test uses. */
export const uniqueUsername = (): string => `test_${randomPart()}`;

/** A client with its own address; it keeps the Session cookie. */
export function createClient() {
  const address = `10.0.0.${randomPart()}`;
  const jar = { sessionId: null as string | null };

  const send = async (path: string, request: RequestInit): Promise<Response> => {
    const headers = new Headers(request.headers);
    headers.set("x-forwarded-for", address);
    if (jar.sessionId !== null) {
      headers.set("cookie", `session_id=${jar.sessionId}`);
    }
    const response = await app.request(path, { ...request, headers }, environment);
    const issued = /session_id=([^;]+)/.exec(response.headers.get("set-cookie") ?? "");
    jar.sessionId = issued?.[1] ?? jar.sessionId;
    return response;
  };

  return {
    jar,
    get: (path: string) => send(path, {}),
    post: (path: string, body?: unknown) =>
      send(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
  };
}

/** The client createClient returns. */
export type Client = ReturnType<typeof createClient>;

/** A rule-satisfying password and the Riddle it answers. */
export async function rulePassword(client: Client): Promise<{ password: string; riddleId: string }> {
  const assigned = await (await client.get("/api/auth/signup-riddle")).json<{ riddle_id: string }>();
  const answer = riddles.find((riddle) => riddle.id === assigned.riddle_id)?.answers[0];
  return { password: `periwinkle scorpio ${answer} 1999!`, riddleId: assigned.riddle_id };
}

/** Sign up a new User; returns its username and password. */
export async function signUp(client: Client, username = uniqueUsername()) {
  const { password, riddleId } = await rulePassword(client);
  const response = await client.post("/api/auth/signup", { username, password, riddle_id: riddleId });
  return { username, password, response };
}

/** Issue one Star through the Batch route. */
export async function issueStar(client: Client): Promise<Star> {
  const response = await client.post("/api/stars/batch", { count: 1 });
  const star = (await response.json<{ stars: Star[] }>()).stars[0];
  if (star === undefined) {
    throw new Error(`the Batch route issued no Star: HTTP ${response.status}`);
  }
  return star;
}

/** The error code of a refused response. */
export async function codeOf(response: Response): Promise<string> {
  return (await response.json<{ code: string }>()).code;
}

const MINUTE = 60_000;
const SAFE_MARGIN = 8_000;

/** Wait out the minute's end, where the local limit resets. */
export const waitOutMinuteEnd = async (): Promise<void> => {
  const remaining = MINUTE - (Date.now() % MINUTE);
  if (remaining < SAFE_MARGIN) {
    await scheduler.wait(remaining);
  }
};
