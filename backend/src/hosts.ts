// Which host a request reached decides local conveniences.

// Local hosts serve `vite dev`; deployed requests never carry them.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

const PRODUCTION_ORIGIN = "https://dyingskies.com";

/** True when the request reached a local development host. */
export function isLocalHost(url: string): boolean {
  return LOCAL_HOSTS.has(new URL(url).hostname);
}

/** True for dyingskies.com, or a local host running production vars. */
export function isProductionHost(url: string): boolean {
  return new URL(url).origin === PRODUCTION_ORIGIN || isLocalHost(url);
}
