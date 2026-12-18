// The Counter's totals and the analytics page's trends.

import { Hono } from "hono";

import type { AppEnvironment } from "../app-environment";

type Totals = { issued: number; saved: number; destroyed: number };
type Trend = { event_day: string; event_type: string; event_count: number };

const TOTALS = `
  SELECT
    (SELECT COALESCE(SUM(counter), 0) FROM sessions) AS issued,
    COUNT(*) FILTER (WHERE destroyed_at IS NULL) AS saved,
    COUNT(destroyed_at) AS destroyed
  FROM saved_stars`;

// A Destroyed Sky keeps its save; a timeless save drops out.
const TRENDS = `
  SELECT substr(event_at, 1, 10) AS event_day, event_type, COUNT(*) AS event_count
  FROM (
    SELECT saved_at AS event_at, 'saved' AS event_type FROM saved_stars WHERE saved_at IS NOT NULL
    UNION ALL
    SELECT destroyed_at, 'destroyed' FROM saved_stars WHERE destroyed_at IS NOT NULL
    UNION ALL
    SELECT created_at, 'signup' FROM users
  )
  GROUP BY event_day, event_type
  ORDER BY event_day`;

/** The /api/stats routes. */
export const statsRoutes = new Hono<AppEnvironment>();

statsRoutes.get("/", async (context) => {
  const totals = await context.env.DATABASE.prepare(TOTALS).first<Totals>();
  if (totals === null) {
    throw new Error("the Counter query returned no row");
  }
  const died = totals.issued - totals.saved - totals.destroyed;
  return context.json({ saved: totals.saved, destroyed: totals.destroyed, died });
});

statsRoutes.get("/trends", async (context) => {
  const database = context.env.DATABASE;
  const [users, trends] = await database.batch<{ total_users: number } | Trend>([
    database.prepare("SELECT COUNT(*) AS total_users FROM users"),
    database.prepare(TRENDS),
  ]);
  return context.json({ ...users?.results[0], trends: trends?.results ?? [] });
});
