import swc from "unplugin-swc"
import { defineConfig } from "vitest/config"

// SWC keeps decorator metadata, which NestJS dependency injection needs.
const plugins = [swc.vite({ module: { type: "es6" } })]

export default defineConfig({
  test: {
    projects: [
      {
        plugins,
        test: { name: "unit", include: ["src/**/*.test.ts"] },
      },
      {
        plugins,
        test: {
          name: "integration",
          include: ["test/**/*.int.test.ts"],
          globalSetup: ["test/global-setup.ts"],
          // Real Postgres + Valkey containers; argon2 is deliberately slow.
          testTimeout: 30_000,
          hookTimeout: 120_000,
          fileParallelism: false,
        },
      },
    ],
  },
})
