import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const requiredFiles = [
  "index.html",
  "styles.css",
  "src/app.js",
  "src/batchline-core.js",
  "tests/core.test.mjs",
  "scripts/verify-browser.mjs",
  "README.md",
  "LICENSE",
  "favicon.svg"
];

for (const file of requiredFiles) {
  await stat(file);
}

const index = await readFile("index.html", "utf8");
if (/https?:\/\//i.test(index)) {
  throw new Error("index.html should not load remote runtime assets");
}

const readme = await readFile("README.md", "utf8");
for (const phrase of [
  "What it does",
  "Why it is useful",
  "Why it may be worth a star",
  "Inspiration",
  "How to run",
  "Verification"
]) {
  if (!readme.includes(phrase)) throw new Error(`README missing section: ${phrase}`);
}

const allFiles = await listFiles(".");
for (const file of allFiles) {
  if (file.includes("node_modules")) throw new Error("node_modules must not be committed");
  if (file.includes(".DS_Store")) throw new Error(".DS_Store must not be committed");
}

console.log(`check ok: ${requiredFiles.length} required files present, ${allFiles.length} files scanned`);

async function listFiles(root) {
  const entries = await readdir(root, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.name === ".git") continue;
    const path = join(root, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(path)));
    else files.push(path);
  }

  return files;
}
