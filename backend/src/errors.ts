// The JSON error envelope every refused request gets.

import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** Answer with the {error, code} envelope and a status. */
export function refuse(context: Context, status: ContentfulStatusCode, code: string): Response {
  return context.json({ error: code, code }, status);
}
