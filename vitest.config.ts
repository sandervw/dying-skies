import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/** Backend tests run in workerd against a local D1. */
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
          // The key behind the Python-made vectors in stars.test.ts.
          SEED_HMAC_SECRET: `${"00".repeat(31)}01`,
        },
      },
    })),
  ],
  test: {
    include: ["backend/tests/**/*.test.ts"],
    setupFiles: ["./backend/tests/apply-migrations.ts"],
  },
});
