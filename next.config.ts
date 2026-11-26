import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.LEETANKI_WINDOWS_BUILD === '1' ? {
    output: 'standalone',
    distDir: '.windows-build/next',
    typescript: { tsconfigPath: '.windows-build/tsconfig.json' },
  } : {}),
  // Desktop releases live separately from development's disposable .next tree.
  ...(process.env.LEETANKI_DESKTOP_BUILD ? {
    distDir: `.desktop-builds/${process.env.LEETANKI_DESKTOP_BUILD}`,
    typescript: { tsconfigPath: '.desktop-builds/tsconfig.json' },
  } : {}),
  // This app always renders live DB state per request (today's queue, progress).
  // The previous caching model keeps that simple; see
  // node_modules/next/dist/docs/01-app/02-guides/caching-without-cache-components.md
  cacheComponents: false,
  // A journal/note can contain up to 10 MB of JSON, including drawing image data.
  // Leave room for Server Action encoding; domain validators retain their limits.
  experimental: {
    serverActions: { bodySizeLimit: '12mb' }, proxyClientMaxBodySize: '550mb',
    // Restoring/writing the multi-GB dev cache can stall this local filesystem.
    // Keep in-memory caching; allow disk caching to be tested explicitly.
    turbopackFileSystemCacheForDev: process.env.NEXT_DEV_DISK_CACHE === '1',
    // Keep unopened editors/tools outside the initial development compilation.
    turbopackLazyDynamicImports: true,
    turbopackLazyDynamicImportsSSR: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        // Keep CSS-module class exports; only global CSS needs this loader.
        condition: { not: { path: /\.module\.css$/ } },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
