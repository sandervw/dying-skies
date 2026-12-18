// Serves the built app with security headers on every page.

import type { Context } from "hono";

import type { AppEnvironment } from "./app-environment";
import { isLocalHost } from "./hosts";

const NONCE_BYTES = 16;

const createNonce = (): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(NONCE_BYTES))));

// Cloudflare stamps the nonce on its injected analytics and bot scripts.
const contentSecurityPolicy = (nonce: string): string =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval' https://static.cloudflareinsights.com`,
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self' https://cloudflareinsights.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

/** Serve the asset, or the app shell, with the security headers. */
export async function servePage(context: Context<AppEnvironment>): Promise<Response> {
  const request = context.req.raw;
  const asset = await context.env.ASSETS.fetch(request);
  // Paths with no file get the app shell, like any single-page app.
  const page = asset.status === 404 ? await context.env.ASSETS.fetch(new URL("/", request.url)) : asset;
  // Asset responses have immutable headers; copy before editing.
  const response = new Response(page.body, page);
  // Vite's inline dev scripts would break the policy on local hosts.
  if (!isLocalHost(request.url)) {
    response.headers.set("Content-Security-Policy", contentSecurityPolicy(createNonce()));
  }
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return response;
}
