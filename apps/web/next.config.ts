import path from "node:path"
import { withSentryConfig } from "@sentry/nextjs/config"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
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
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.API_ORIGIN ?? "http://localhost:4000"}/api/:path*`,
      },
    ]
  },
  turbopack: {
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
