// Star issuance, saving, destroying, and listing.

import { env as environment } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { decodeBase64Url } from "../src/core/encoding";
import { importSeedKey, issueStars } from "../src/seeds";
import { codeOf, createClient, issueStar, signUp, waitOutMinuteEnd } from "./client";
import type { Star } from "./client";

const BATCH_LIMIT = 60;

const byteLength = (token: string): number | undefined => decodeBase64Url(token)?.length;

const sessionCount = async (): Promise<number | null> =>
  environment.DATABASE.prepare("SELECT COUNT(*) AS total FROM sessions").first<number>("total");

const savedSeeds = async (client: ReturnType<typeof createClient>): Promise<string[]> => {
  const mine = await (await client.get("/api/stars/mine")).json<{ stars: { seed: string }[] }>();
  return mine.stars.map((star) => star.seed);
};

describe("POST /api/stars/batch", () => {
  it("sets a Session cookie and issues new Stars each time", async () => {
    const client = createClient();
    const response = await client.post("/api/stars/batch", { count: 5 });
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("session_id=");

    const first = (await response.json<{ stars: Star[] }>()).stars;
    expect(first).toHaveLength(5);
    for (const star of first) {
      expect(byteLength(star.seed)).toBe(32);
      expect(byteLength(star.tag)).toBe(32);
    }

    const second = (await (await client.post("/api/stars/batch", { count: 5 })).json<{ stars: Star[] }>()).stars;
    const seeds = new Set([...first, ...second].map((star) => star.seed));
    expect(seeds.size).toBe(10);
  });

  it("derives the Seed and Tag the Python backend derived", async () => {
    const key = await importSeedKey(environment.SEED_HMAC_SECRET);
    expect(await issueStars(key, "test-session-id", 7, 1)).toEqual([
      { seed: "h0l0pl6lR-T5zpgbkiXyE9nc1MYzu7tYGr8KiZXuUp4", tag: "B6dCKrX6MkIGcbfg0ZmuJPHcRrlZe1MacaQR5-bkua4" },
    ]);
  });

  it("refuses a count outside 1 to 105", async () => {
    const client = createClient();
    for (const count of [0, 106, 1.5, "5"]) {
      expect((await client.post("/api/stars/batch", { count })).status).toBe(422);
    }
    expect((await client.post("/api/stars/batch", { count: 105 })).status).toBe(200);
  });

  it("answers 429 past the limit and creates no Session", async () => {
    await waitOutMinuteEnd();
    const client = createClient();
    for (let sent = 0; sent < BATCH_LIMIT; sent += 1) {
      expect((await client.post("/api/stars/batch", { count: 1 })).status).toBe(200);
    }
    client.jar.sessionId = null;
    const sessionsBefore = await sessionCount();

    const limited = await client.post("/api/stars/batch", { count: 1 });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await sessionCount()).toBe(sessionsBefore);
  });

  it("replaces an unknown Session cookie, never adopts it", async () => {
    const client = createClient();
    client.jar.sessionId = "forged";
    const response = await client.post("/api/stars/batch", { count: 1 });
    expect(response.status).toBe(200);
    expect(client.jar.sessionId).not.toBe("forged");
  });
});

describe("POST /api/stars/save", () => {
  it("saves a Star issued before signup once, then refuses it", async () => {
    const client = createClient();
    const star = await issueStar(client);
    const anonymousSession = client.jar.sessionId;
    await signUp(client);
    expect(client.jar.sessionId).not.toBe(anonymousSession);

    const first = await client.post("/api/stars/save", star);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ status: "saved" });

    const second = await client.post("/api/stars/save", star);
    expect(second.status).toBe(409);
    expect(await codeOf(second)).toBe("already_saved");
  });

  it("refuses a tampered Tag", async () => {
    const client = createClient();
    await signUp(client);
    const star = await issueStar(client);
    const swapped = star.tag.startsWith("A") ? "B" : "A";

    const response = await client.post("/api/stars/save", { ...star, tag: swapped + star.tag.slice(1) });
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("invalid_tag");
  });

  it("refuses a Seed that is not 32 bytes of base64url", async () => {
    const client = createClient();
    await signUp(client);
    const star = await issueStar(client);
    for (const seed of [star.seed.slice(0, -4), `${star.seed.slice(0, -1)}!`]) {
      const response = await client.post("/api/stars/save", { ...star, seed });
      expect(response.status).toBe(400);
      expect(await codeOf(response)).toBe("malformed_input");
    }
  });

  it("refuses an anonymous caller", async () => {
    const client = createClient();
    const response = await client.post("/api/stars/save", await issueStar(client));
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("not_authenticated");
  });
});

describe("GET /api/stars/mine", () => {
  it("refuses an anonymous caller", async () => {
    const response = await createClient().get("/api/stars/mine");
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("not_authenticated");
  });

  it("lists the caller's Saved Seeds newest first", async () => {
    const client = createClient();
    await signUp(client);
    const first = await issueStar(client);
    const second = await issueStar(client);
    await client.post("/api/stars/save", first);
    await client.post("/api/stars/save", second);

    const mine = await client.get("/api/stars/mine");
    expect(mine.status).toBe(200);
    const stars = (await mine.json<{ stars: { seed: string; saved_at: string }[] }>()).stars;
    expect(stars.map((star) => star.seed)).toEqual([second.seed, first.seed]);
    expect(stars[0]?.saved_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
  });

  it("never lists another User's Seeds", async () => {
    const one = createClient();
    await signUp(one);
    const starOne = await issueStar(one);
    await one.post("/api/stars/save", starOne);

    const two = createClient();
    await signUp(two);
    const starTwo = await issueStar(two);
    await two.post("/api/stars/save", starTwo);

    expect(await savedSeeds(one)).toEqual([starOne.seed]);
    expect(await savedSeeds(two)).toEqual([starTwo.seed]);
    const theft = await two.post("/api/stars/destroy", { seed: starOne.seed });
    expect(theft.status).toBe(404);
  });
});

describe("POST /api/stars/destroy", () => {
  it("refuses an anonymous caller", async () => {
    const client = createClient();
    const star = await issueStar(client);
    const response = await client.post("/api/stars/destroy", { seed: star.seed });
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("not_authenticated");
  });

  it("removes a Saved Sky for good", async () => {
    const client = createClient();
    await signUp(client);
    const star = await issueStar(client);
    await client.post("/api/stars/save", star);

    const response = await client.post("/api/stars/destroy", { seed: star.seed });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "destroyed" });
    expect(await savedSeeds(client)).not.toContain(star.seed);

    const resave = await client.post("/api/stars/save", star);
    expect(resave.status).toBe(409);
    expect(await codeOf(resave)).toBe("already_destroyed");
    const again = await client.post("/api/stars/destroy", { seed: star.seed });
    expect(again.status).toBe(404);
  });

  it("refuses a Seed that was never Saved, and a truncated one", async () => {
    const client = createClient();
    await signUp(client);
    const star = await issueStar(client);

    const neverSaved = await client.post("/api/stars/destroy", { seed: star.seed });
    expect(neverSaved.status).toBe(404);
    expect(await codeOf(neverSaved)).toBe("not_saved");

    const truncated = await client.post("/api/stars/destroy", { seed: star.seed.slice(0, -4) });
    expect(truncated.status).toBe(400);
    expect(await codeOf(truncated)).toBe("malformed_input");
  });
});
