import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { dirname, join } from "node:path";

const staging = await mkdtemp(".billing-export-");

async function files(directory, relative = "") {
  const entries = await readdir(join(directory, relative), {
    withFileTypes: true,
  });
  const groups = await Promise.all(
    entries.map((entry) => {
      const path = join(relative, entry.name);
      return entry.isDirectory() ? files(directory, path) : [path];
    }),
  );
  return groups.flat();
}

async function publish(source, paths) {
  for (const path of paths) {
    const destination = join("out", path);
    await mkdir(dirname(destination), { recursive: true });
    const temporary = destination + ".publishing";
    await copyFile(join(source, path), temporary);
    await rename(temporary, destination);
  }
}

try {
  const build = spawnSync(
    process.execPath,
    ["node_modules/next/dist/bin/next", "build", ...process.argv.slice(2)],
    {
      stdio: "inherit",
      env: { ...process.env, BILLING_EXPORT_DIR: staging },
    },
  );
  if (build.error) throw build.error;
  if (build.status !== 0)
    throw Error("Static build failed. The previous out directory was kept.");

  const paths = await files(staging);
  const available = new Set(paths);
  const { version } = JSON.parse(
    await readFile("node_modules/pdfjs-dist/package.json", "utf8"),
  );
  const required = [
    `pdf-workers/${version}.mjs`,
    "index.html",
    "invoices/new/index.html",
    "pdf.worker.min.mjs",
    "fonts/inconsolata-latin-700-normal.woff",
    "fonts/inconsolata-latin-ext-700-normal.woff",
  ];
  for (const path of required) {
    if (!available.has(path) || !(await stat(join(staging, path))).size)
      throw Error("Missing static file " + path);
  }
  const references = new Set();
  for (const path of paths.filter((path) =>
    /\.(?:html|txt|js|css)$/.test(path),
  )) {
    const contents = await readFile(join(staging, path), "utf8");
    for (const [reference] of contents.matchAll(
      /(?:_next\/)?static\/(?:chunks|media)\/[\w.~-]+\.(?:m?js|css|woff2?)(?![\w.-])/g,
    )) {
      references.add(
        reference.startsWith("_next/") ? reference : "_next/" + reference,
      );
    }
  }
  for (const reference of references) {
    if (!available.has(reference))
      throw Error("Missing referenced asset " + reference);
  }

  // Publish assets first, then routes. Already open tabs keep their old hashed
  // chunks because publishing a new export does not replace the whole directory.
  await publish(
    staging,
    paths.filter((path) => !/\.(?:txt|html)$/.test(path)),
  );
  await publish(
    staging,
    paths.filter((path) => path.endsWith(".txt")),
  );
  await publish(
    staging,
    paths.filter((path) => path.endsWith(".html")),
  );
  console.log(
    `Published out/ with ${references.size} verified static references. Previous hashed assets retained.`,
  );
} finally {
  await rm(staging, { recursive: true, force: true });
}
