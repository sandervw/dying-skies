// Serves the built app with security headers on every page.

interface Environment {
  ASSETS: { fetch: (input: Request | string) => Promise<Response> };
  API_BASE_URL: string;
}

const NONCE_BYTES = 16;

/** A fresh base64 nonce for one response. */
const createNonce = (): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(NONCE_BYTES))));

// Cloudflare stamps the nonce on its injected analytics and bot scripts.
const buildContentSecurityPolicy = (nonce: string, apiBaseUrl: string): string =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval' https://static.cloudflareinsights.com`,
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${apiBaseUrl} https://cloudflareinsights.com`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

/** Serves assets with headers; the zone adds HSTS and nosniff. */
export default {
  /** Serve the asset, then add the security headers. */
  async fetch(request: Request, environment: Environment): Promise<Response> {
    if (!environment.API_BASE_URL) {
      throw new Error("API_BASE_URL is unset; deploy with --var API_BASE_URL:<origin>");
    }
    const asset = await environment.ASSETS.fetch(request);
    // Paths with no file get the app shell, like any single-page app.
    const page =
      asset.status === 404 ? await environment.ASSETS.fetch(new URL("/", request.url).href) : asset;
    // Asset responses have immutable headers; copy before editing.
    const response = new Response(page.body, page);
    const policy = buildContentSecurityPolicy(createNonce(), environment.API_BASE_URL);
    response.headers.set("Content-Security-Policy", policy);
    response.headers.set("X-Frame-Options", "DENY");
    // no-referrer would hide the Origin the API checks.
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    return response;
  },
};
