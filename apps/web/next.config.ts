import path from "node:path"
import { withSentryConfig } from "@sentry/nextjs/config"
import type { NextConfig } from "next"

const showcase = process.env.NEXT_PUBLIC_SHOWCASE === "1"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Built next to a normal build (and its dev server) without clobbering it.
  distDir: showcase ? ".next-showcase" : ".next",
  // Docker image (apps/web/Dockerfile): a self-contained server.js with only
  // the files it needs. The monorepo root lets tracing follow workspace packages.
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  experimental: {
    // Local patient-file uploads (K-035) pass through this rewrite; the
    // default 10 MB would cut X-ray archives. In AWS files go straight to S3.
    proxyClientMaxBodySize: "110mb",
  },
  // The API lives under the same origin (/api) so session cookies are
  // first-party. In production kamal-proxy routes /api to the API container
  // before it reaches Next.js; locally this rewrite does the same.
  async rewrites() {
    // The showcase build (K-047) has no API: lib/showcase answers in the browser.
    if (showcase) return []
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.API_ORIGIN ?? "http://localhost:4000"}/api/:path*`,
      },
    ]
  },
  // The showcase is embedded by the marketing site (apps/site) only.
  async headers() {
    if (!showcase) return []
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' ${process.env.SITE_ORIGIN ?? "http://localhost:3100"}`,
          },
        ],
      },
    ]
  },
  turbopack: {
    // Normal builds get a stub: the showcase code and its data stay out (K-047).
    resolveAlias: showcase ? {} : { "@/lib/showcase": "./lib/showcase/disabled.ts" },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
}

// Source maps are uploaded only when SENTRY_AUTH_TOKEN is set (deploy build)
// and are not served to browsers.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
  telemetry: false,
})
