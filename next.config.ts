import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app always renders live DB state per request (today's queue, progress).
  // The previous caching model keeps that simple; see
  // node_modules/next/dist/docs/01-app/02-guides/caching-without-cache-components.md
  cacheComponents: false,
  // A journal/note can contain up to 10 MB of JSON, including drawing image data.
  // Leave room for Server Action encoding; domain validators retain their limits.
  experimental: { serverActions: { bodySizeLimit: '12mb' }, proxyClientMaxBodySize: '550mb' },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
