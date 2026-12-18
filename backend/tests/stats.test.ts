// The Counter's totals, the trends, and the Worker's host rules.

import { env as environment } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { app } from "../src/index";
import { codeOf, createClient, issueStar, signUp, waitOutMinuteEnd } from "./client";

type Totals = { saved: number; destroyed: number; died: number };
type Trends = { total_users: number; trends: { event_day: string; event_type: string; event_count: number }[] };

const totals = async (): Promise<Totals> => (await createClient().get("/api/stats")).json<Totals>();

describe("GET /api/stats", () => {
  it("holds exactly saved, destroyed, and died", async () => {
    const response = await createClient().get("/api/stats");
    expect(response.status).toBe(200);
    expect(Object.keys(await response.json<Totals>()).sort()).toEqual(["destroyed", "died", "saved"]);
  });

  it("moves a Sky from died to saved to destroyed", async () => {
    const before = await totals();
    const client = createClient();
    await signUp(client);
    const first = await issueStar(client);
    await issueStar(client);
    await client.post("/api/stars/save", first);

    const saved = await totals();
    expect(saved).toEqual({ saved: before.saved + 1, destroyed: before.destroyed, died: before.died + 1 });

    await client.post("/api/stars/destroy", { seed: first.seed });
    expect(await totals()).toEqual({ ...saved, saved: before.saved, destroyed: before.destroyed + 1 });
  });
});

describe("GET /api/stats/trends", () => {
  it("counts signups, saves, and destroys by day", async () => {
    const client = createClient();
    await signUp(client);
    const star = await issueStar(client);
    await client.post("/api/stars/save", star);
    await client.post("/api/stars/destroy", { seed: star.seed });

    const body = await (await client.get("/api/stats/trends")).json<Trends>();
    const today = new Date().toISOString().slice(0, 10);
    expect(body.total_users).toBeGreaterThanOrEqual(1);
    for (const eventType of ["signup", "saved", "destroyed"]) {
      const trend = body.trends.find((row) => row.event_type === eventType && row.event_day === today);
      expect(trend?.event_count).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("the Worker", () => {
  it("answers health, and 404 JSON for an unknown API path", async () => {
    const client = createClient();
    expect(await (await client.get("/api/health")).json()).toEqual({ status: "ok" });
    const missing = await client.get("/api/missing");
    expect(missing.status).toBe(404);
    expect(await codeOf(missing)).toBe("not_found");
  });

  it("hides production from every host but dyingskies.com", async () => {
    const production = { ...environment, APP_ENVIRONMENT: "production" };
    const versionUrl = "https://abc123-dying-skies.example.workers.dev/api/health";
    expect((await app.request(versionUrl, {}, production)).status).toBe(404);
    expect((await app.request("https://dyingskies.com/api/health", {}, production)).status).toBe(200);
  });

  it("marks Preview responses noindex", async () => {
    const preview = { ...environment, APP_ENVIRONMENT: "preview" };
    const response = await app.request("https://branch-dying-skies.example.workers.dev/api/health", {}, preview);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("names the client by cf-connecting-ip off local hosts", async () => {
    const preview = { ...environment, APP_ENVIRONMENT: "preview" };
    const login = (forwardedFor: string) =>
      app.request(
        "https://branch-dying-skies.example.workers.dev/api/auth/login",
        {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": forwardedFor },
          body: JSON.stringify({ username: "nobody-here", password: "wrong" }),
        },
        preview,
      );
    await waitOutMinuteEnd();
    const statuses: number[] = [];
    for (let sent = 0; sent < 11; sent += 1) {
      statuses.push((await login(`10.9.9.${sent}`)).status);
    }
    // A spoofed X-Forwarded-For buys no extra attempts.
    expect(statuses.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => 401));
    expect(statuses[10]).toBe(429);
  });
});
