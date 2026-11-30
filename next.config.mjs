/** @type {import('next').NextConfig} */
// NEXT_EXPORT=1 (scripts/build-web.mjs): static HTML in out/, served by the C++ server; no Node at runtime.
// Otherwise: the TypeScript server build used by the dev preview until the C++ server replaces it.
const exportMode = process.env.NEXT_EXPORT === "1";
const apiPort = process.env.API_PORT || "3400";

const nextConfig = {
  ...(exportMode ? { output: "export", trailingSlash: false } : { output: "standalone" }),
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  typescript: { ignoreBuildErrors: false },
  devIndicators: false,
  // No image optimizer without a Node server: serve the pre-sized JPEGs as they are.
  images: exportMode
    ? { unoptimized: true }
    : { formats: ["image/avif", "image/webp"], deviceSizes: [390, 640, 828, 1080, 1440, 1920], imageSizes: [64, 96, 128, 256, 384] },
  // `npm run dev:web`: UI dev server that proxies /api to the C++ server (dev only; export has no rewrites).
  ...(process.env.DEV_WEB === "1" ? { rewrites: async () => [{ source: "/api/:path*", destination: `http://localhost:${apiPort}/api/:path*` }] } : {}),
};
export default nextConfig;
