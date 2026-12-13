import type { NextConfig } from "next";

const config: NextConfig = {
  distDir: process.env.BILLING_EXPORT_DIR || ".next",
  output: "export",
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: { root: __dirname },
};

export default config;
