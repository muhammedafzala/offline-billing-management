import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

export default defineConfig([...next, ...typescript, globalIgnores(["public/pdf.worker.min.mjs","public/pdf-workers/**", ".next/**", "archive/**", "android/**", "ios/**", "out/**", ".billing-export-*/**", "next-env.d.ts"])]);
