import { copyFile, mkdir, readFile } from "node:fs/promises";

const packageDir = "node_modules/pdfjs-dist";
const { version } = JSON.parse(
  await readFile(packageDir + "/package.json", "utf8"),
);
const worker = packageDir + "/legacy/build/pdf.worker.min.mjs";
await mkdir("public/pdf-workers", { recursive: true });
await copyFile(worker, `public/pdf-workers/${version}.mjs`);
await copyFile(worker, "public/pdf.worker.min.mjs"); // Existing tabs still request this path.
