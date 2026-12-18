// The Worker: the API under /api, and the app's pages.

import { Hono } from "hono";

import type { AppEnvironment } from "./app-environment";
import { refuse } from "./errors";
import { isProductionHost } from "./hosts";
import { servePage } from "./pages";
import { authRoutes } from "./routes/auth";
import { starRoutes } from "./routes/stars";
import { statsRoutes } from "./routes/stats";

/** The Hono app; tests call it with request(). */
export const app = new Hono<AppEnvironment>();

// Old production versions on Version URLs must not reach production data.
app.use(async (context, next) => {
  const isProduction = context.env.APP_ENVIRONMENT === "production";
  if (isProduction && !isProductionHost(context.req.url)) {
    return context.notFound();
  }
  await next();
});

// Keep search engines away from Preview responses.
app.use(async (context, next) => {
  await next();
  if (context.env.APP_ENVIRONMENT === "preview") {
    context.header("X-Robots-Tag", "noindex");
  }
});

app.get("/api/health", (context) => context.json({ status: "ok" }));
app.route("/api/auth", authRoutes);
app.route("/api/stars", starRoutes);
app.route("/api/stats", statsRoutes);
app.all("/api/*", (context) => refuse(context, 404, "not_found"));
app.get("*", servePage);

export default app;
