import type { NextConfig } from "next"

// Static marketing site (K-048): plain files, hosted anywhere. The interactive
// panel inside it is the showcase build of apps/web (K-047) in an iframe.
const nextConfig: NextConfig = {
  output: "export",
  poweredByHeader: false,
  images: { unoptimized: true },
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
