import type { NextConfig } from "next";

const config: NextConfig = {
  distDir: process.env.BILLING_EXPORT_DIR || ".next",
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: { root: __dirname },
};

export default config;
