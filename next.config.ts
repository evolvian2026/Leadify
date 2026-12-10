import type { NextConfig } from "next";

/**
 * Static export for GitHub Pages. The site is served from /<repo>/, so CI sets
 * NEXT_PUBLIC_BASE_PATH (e.g. "/Leadify"); locally it is empty.
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  assetPrefix: basePath || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
