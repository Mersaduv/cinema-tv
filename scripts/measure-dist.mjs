import { readdir, stat, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else {
      const info = await stat(full);
      files.push({
        file: path.relative(dist, full).replaceAll("\\", "/"),
        bytes: info.size,
      });
    }
  }
  return files;
}

const files = await walk(dist);
const js = files.filter((f) => f.file.endsWith(".js"));
const css = files.filter((f) => f.file.endsWith(".css"));
const sum = (list) => list.reduce((acc, item) => acc + item.bytes, 0);

const report = {
  generatedAt: new Date().toISOString(),
  totalBytes: sum(files),
  jsBytes: sum(js),
  cssBytes: sum(css),
  files,
};

await writeFile(path.join(root, "docs/phase1-bundle-size.json"), JSON.stringify(report, null, 2));

const resultsPath = path.join(root, "docs/phase1-test-results.md");
let md = await readFile(resultsPath, "utf8");
md = md.replace(
  /\| JS size \(dist\) \| _filled by script_ \|/,
  `| JS size (dist) | ${report.jsBytes} bytes (${(report.jsBytes / 1024).toFixed(1)} KiB) |`,
);
md = md.replace(
  /\| CSS size \(dist\) \| _filled by script_ \|/,
  `| CSS size (dist) | ${report.cssBytes} bytes (${(report.cssBytes / 1024).toFixed(1)} KiB) |`,
);
await writeFile(resultsPath, md);

console.log(
  `Bundle JS=${report.jsBytes} CSS=${report.cssBytes} TOTAL=${report.totalBytes}`,
);
