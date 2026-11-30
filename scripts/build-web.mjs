// Builds the static frontend into out/ for the C++ server (NEXT_EXPORT=1).
// Runs in a scratch copy (.web-build/) without the old TypeScript API routes, so the dev preview keeps working.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();
const work = path.join(root, ".web-build");
const skip = new Set([path.join("src", "app", "api"), path.join("src", "instrumentation.ts")]);

fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work);
for (const f of ["src", "public", "docs", "next.config.mjs", "tailwind.config.ts", "postcss.config.js", "tsconfig.json", "package.json", "next-env.d.ts"]) {
  if (!fs.existsSync(path.join(root, f))) continue;
  fs.cpSync(path.join(root, f), path.join(work, f), {
    recursive: true,
    filter: (s) => { const rel = path.relative(root, s); return !skip.has(rel) && !rel.startsWith(path.join("public", "uploads") + path.sep); },
  });
}
fs.symlinkSync(path.join(root, "node_modules"), path.join(work, "node_modules"), "junction");

execSync("npx next build", { cwd: work, stdio: "inherit", env: { ...process.env, NEXT_EXPORT: "1", NEXT_DIST_DIR: ".next", NEXT_TELEMETRY_DISABLED: "1" } });

const out = path.join(root, "out");
fs.rmSync(out, { recursive: true, force: true });
fs.renameSync(path.join(work, "out"), out);
fs.rmSync(work, { recursive: true, force: true });
const pages = fs.readdirSync(out, { recursive: true }).filter((f) => String(f).endsWith(".html")).length;
console.log(`build-web: static site in out/ (${pages} HTML files)`);
