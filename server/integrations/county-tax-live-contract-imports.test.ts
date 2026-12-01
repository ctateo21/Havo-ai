/**
 * Guard for the weekly "County tax live contract check" GitHub workflow.
 *
 * That workflow runs scripts/county-tax-live-contract.test.ts with only
 * FIRECRAWL_API_KEY set: no DATABASE_URL and no Supabase secrets. If any module
 * it imports opens a database connection at import time, every scheduled run
 * dies before contacting a county provider. This test imports the same
 * modules in a child process with those variables removed.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const CONTRACT_TEST = path.join(ROOT, "scripts/county-tax-live-contract.test.ts");

const STRIPPED_ENV_KEYS = [
  "DATABASE_URL",
  "PGHOST",
  "PGUSER",
  "PGPASSWORD",
  "PGDATABASE",
  "PGPORT",
  "VITE_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

function contractTestServerImports(): string[] {
  const source = readFileSync(CONTRACT_TEST, "utf8");
  const specifiers = [...source.matchAll(/from\s+["'](\.\.\/server\/[^"']+)["']/g)]
    .map(match => match[1]);
  return [...new Set(specifiers)].map(specifier =>
    path.resolve(path.dirname(CONTRACT_TEST), `${specifier}.ts`));
}

test("live county-tax contract modules import without database or Supabase secrets", () => {
  const modules = contractTestServerImports();
  assert.ok(
    modules.length >= 4,
    `expected the contract test to import its provider modules, found ${modules.length}`,
  );

  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of STRIPPED_ENV_KEYS) delete env[key];

  const script = [
    `const modules = ${JSON.stringify(modules)};`,
    "for (const modulePath of modules) await import(modulePath);",
    'console.log("contract-imports-ok");',
  ].join("\n");

  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", script],
    { cwd: ROOT, env, encoding: "utf8", timeout: 60_000 },
  );

  assert.equal(
    result.status,
    0,
    `importing contract modules without DATABASE_URL failed:\n${result.stderr}`,
  );
  assert.match(result.stdout, /contract-imports-ok/);
});
