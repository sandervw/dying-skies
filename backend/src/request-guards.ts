// Guards at the request edge: the rate limit and the JSON body.

import { createMiddleware } from "hono/factory";
import type { z } from "zod";

import type { AppEnvironment } from "./app-environment";
import { refuse } from "./errors";
import { isLocalHost } from "./hosts";

type LimiterName = "TEN_PER_MINUTE" | "SIXTY_PER_MINUTE";

const LIMIT_PERIOD_SECONDS = "60";

// Only the black-box suite, on a local host, names its own address.
const clientAddress = (request: Request): string => {
  const header = isLocalHost(request.url) ? "x-forwarded-for" : "cf-connecting-ip";
  return request.headers.get(header) ?? "unknown";
};

/** Refuse with 429 once a client address passes a route's limit. */
export function limitPerAddress(limiterName: LimiterName) {
  return createMiddleware<AppEnvironment>(async (context, next) => {
    const key = `${context.req.path}:${clientAddress(context.req.raw)}`;
    const outcome = await context.env[limiterName].limit({ key });
    if (!outcome.success) {
      context.header("Retry-After", LIMIT_PERIOD_SECONDS);
      return refuse(context, 429, "rate_limited");
    }
    await next();
  });
}

const parseBody = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    return undefined;
  }
};

/** The JSON body parsed by a schema; null when malformed. */
export async function readBody<Shape>(request: Request, schema: z.ZodType<Shape>): Promise<Shape | null> {
  // Cross-site forms cannot send JSON, so this stops forged posts.
  const isBodyTyped = request.headers.get("content-type")?.startsWith("application/json") ?? false;
  if (!isBodyTyped) {
    return null;
  }
  const parsed = schema.safeParse(parseBody(await request.text()));
  return parsed.success ? parsed.data : null;
}
