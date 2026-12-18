// Signup, login, logout, the current User, and Login eviction.

import { env as environment } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { app } from "../src/index";
import { codeOf, createClient, issueStar, rulePassword, signUp, uniqueUsername } from "./client";
import type { Client } from "./client";

// Written by argon2-cffi 25.1, as every production hash was.
const PYTHON_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$v1vk7IHySuh0uETyst68uQ$M6lC799HQMrY3DPEYXxXHO4dhzR17AzfReSVj6F+Jwo";
const PYTHON_PASSWORD = "periwinkle scorpio echo 1999!";

const isLoggedIn = async (client: Client, sessionId: string | null): Promise<boolean> => {
  client.jar.sessionId = sessionId;
  return (await client.get("/api/auth/me")).status === 200;
};

describe("signup", () => {
  it("succeeds once, then refuses the taken username", async () => {
    const client = createClient();
    const first = await signUp(client);
    expect(first.response.status).toBe(200);
    expect(await first.response.json()).toMatchObject({ username: first.username });

    const second = await signUp(createClient(), first.username);
    expect(second.response.status).toBe(409);
    expect(await codeOf(second.response)).toBe("username_taken");
  });

  it("refuses a weak password with the failing rules", async () => {
    const client = createClient();
    const { riddleId } = await rulePassword(client);
    const body = { username: uniqueUsername(), password: "hunter2", riddle_id: riddleId };
    const response = await client.post("/api/auth/signup", body);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      code: "weak_password",
      rules: { color: false, zodiac: false, riddle: false, digit: true, special: false },
    });
  });

  it("refuses a malformed body, and a body not sent as JSON", async () => {
    const client = createClient();
    const { password, riddleId } = await rulePassword(client);
    const short = await client.post("/api/auth/signup", { username: "ab", password, riddle_id: riddleId });
    expect(short.status).toBe(422);
    expect(await codeOf(short)).toBe("malformed_request");

    // A cross-site form can post text, never JSON.
    const body = JSON.stringify({ username: uniqueUsername(), password, riddle_id: riddleId });
    const form = { method: "POST", headers: { "content-type": "text/plain" }, body };
    const forged = await app.request("/api/auth/signup", form, environment);
    expect(forged.status).toBe(422);
  });
});

describe("login", () => {
  it("logs in on a new Session; a wrong password or username fails", async () => {
    const client = createClient();
    const { username, password } = await signUp(client);
    await client.post("/api/auth/logout");
    const loggedOutSession = client.jar.sessionId;

    const wrong = await client.post("/api/auth/login", { username, password: "nope" });
    expect(wrong.status).toBe(401);
    expect(await codeOf(wrong)).toBe("invalid_credentials");
    expect(wrong.headers.get("set-cookie")).toBeNull();

    const unknown = await client.post("/api/auth/login", { username: uniqueUsername(), password });
    expect(unknown.status).toBe(401);
    expect(await codeOf(unknown)).toBe("invalid_credentials");

    const right = await client.post("/api/auth/login", { username, password });
    expect(right.status).toBe(200);
    expect(await right.json()).toMatchObject({ username });
    expect(client.jar.sessionId).not.toBe(loggedOutSession);
    expect((await client.get("/api/auth/me")).status).toBe(200);
    expect(await isLoggedIn(client, loggedOutSession)).toBe(false);
  });

  it("verifies a hash that the Python backend wrote", async () => {
    const username = uniqueUsername();
    await environment.DATABASE.prepare("INSERT INTO users (id, username, password_hash) VALUES (?1, ?2, ?3)")
      .bind(crypto.randomUUID(), username, PYTHON_HASH)
      .run();
    const client = createClient();

    const wrong = await client.post("/api/auth/login", { username, password: `${PYTHON_PASSWORD}?` });
    expect(wrong.status).toBe(401);
    const right = await client.post("/api/auth/login", { username, password: PYTHON_PASSWORD });
    expect(right.status).toBe(200);
  });

  it("sets an HttpOnly, SameSite=Lax cookie for one year", async () => {
    const client = createClient();
    const { response } = await signUp(client);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=31536000");
    expect(cookie).toContain("Path=/");
  });

  it("evicts the oldest of five Logins but keeps its Session", async () => {
    const client = createClient();
    const { username, password } = await signUp(client);
    const oldest = client.jar.sessionId;
    const firstStar = await issueStar(client);
    const diedBefore = (await (await client.get("/api/stats")).json<{ died: number }>()).died;

    const newer: (string | null)[] = [];
    for (const _ of [1, 2, 3, 4]) {
      client.jar.sessionId = null;
      const login = await client.post("/api/auth/login", { username, password });
      expect(login.status).toBe(200);
      newer.push(client.jar.sessionId);
    }

    for (const sessionId of newer) {
      expect(await isLoggedIn(client, sessionId)).toBe(true);
    }
    expect(await isLoggedIn(client, oldest)).toBe(false);
    expect((await (await client.get("/api/stats")).json<{ died: number }>()).died).toBe(diedBefore);
    client.jar.sessionId = oldest;
    expect((await issueStar(client)).seed).not.toBe(firstStar.seed);
  });
});

describe("GET /api/auth/me", () => {
  it("is 401 when anonymous, 200 after signup, 401 after logout", async () => {
    const client = createClient();
    const anonymous = await client.get("/api/auth/me");
    expect(anonymous.status).toBe(401);
    expect(await codeOf(anonymous)).toBe("not_authenticated");

    const { username } = await signUp(client);
    const authenticated = await client.get("/api/auth/me");
    expect(authenticated.status).toBe(200);
    expect(await authenticated.json()).toMatchObject({ username });

    await client.post("/api/auth/logout");
    expect((await client.get("/api/auth/me")).status).toBe(401);
  });
});

describe("POST /api/auth/password/check", () => {
  it("answers one boolean per rule and never the word lists", async () => {
    const client = createClient();
    const { password, riddleId } = await rulePassword(client);
    const response = await client.post("/api/auth/password/check", { password, riddle_id: riddleId });
    expect(await response.json()).toEqual({
      rules: { color: true, zodiac: true, riddle: true, digit: true, special: true },
    });
  });
});
