import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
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

export default nextConfig
