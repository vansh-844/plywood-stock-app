import type { NextConfig } from "next";

const security = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" }, // the print button loads our own PDF in a hidden frame
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  // Cache Components keeps old pages alive in the background. A shop must never see an old balance
  // or a bill that was already saved, so every page is read fresh from the database.
  cacheComponents: false,
  // Only the Docker image needs the copy with its own server. See Dockerfile.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  poweredByHeader: false,
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: { "/api/files/**": ["./assets/fonts/*.ttf"] },
  headers: async () => [{ source: "/:path*", headers: security }],
  // Addresses from before Sales and Purchase had pages of their own. Not permanent, so browsers do not remember them
  redirects: async () => [
    { source: "/bills", destination: "/sales", permanent: false },
    { source: "/stock/goods-in", destination: "/purchases", permanent: false },
    { source: "/stock/goods-in/:rest*", destination: "/purchases/:rest*", permanent: false },
  ],
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
};

export default nextConfig;
