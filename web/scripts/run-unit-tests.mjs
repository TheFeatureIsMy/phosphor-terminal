import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");

function collectTests(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTests(full, acc);
    } else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
      acc.push(full);
    }
  }
  return acc.sort();
}

const server = await createServer({
  root: webRoot,
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});

let passed = 0;
let failed = 0;

try {
  const files = collectTests(path.join(webRoot, "src"));
  if (files.length === 0) {
    console.error("No *.test.ts files found under src/");
    process.exitCode = 1;
  }
  for (const file of files) {
    const rel = path.relative(webRoot, file);
    const mod = await server.ssrLoadModule(file);
    const suite = mod.tests ?? mod.default;
    if (!Array.isArray(suite)) {
      throw new Error(`${rel} must export a 'tests' array of [name, fn] tuples`);
    }
    for (const [name, fn] of suite) {
      try {
        await fn(assert);
        passed += 1;
        console.log(`  PASS  ${rel} :: ${name}`);
      } catch (err) {
        failed += 1;
        console.error(`  FAIL  ${rel} :: ${name}`);
        console.error(`        ${err instanceof Error ? err.stack || err.message : String(err)}`);
      }
    }
  }
} finally {
  await server.close();
}

console.log(`\nUnit tests: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
