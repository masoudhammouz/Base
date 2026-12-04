// seed:demo must refuse to run without ALLOW_SEED=1 on the command line. Run: npm test
// The script gets an unreachable DATABASE_URL (dotenv never overrides a set var),
// so even if the guard broke, this test could not write to any database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = process.cwd();
const tsx = join(root, "node_modules", "tsx", "dist", "cli.mjs");
const script = join(root, "scripts", "seed-demo.ts");
const FAKE_DB = "postgres://guard-test:x@127.0.0.1:1/none";

function runSeed(allow: string | undefined, cwd = root, withDbVar = true) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (withDbVar) env.DATABASE_URL = FAKE_DB;
  else delete env.DATABASE_URL;
  if (allow === undefined) delete env.ALLOW_SEED;
  else env.ALLOW_SEED = allow;
  return spawnSync(process.execPath, [tsx, script], { cwd, env, encoding: "utf8", timeout: 60_000 });
}

for (const value of [undefined, "", "0", "true", "yes"]) {
  test(`seed:demo refuses with ALLOW_SEED=${JSON.stringify(value)}`, () => {
    const r = runSeed(value);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Refused: seed:demo writes demo data to 127\.0\.0\.1/);
  });
}

test("ALLOW_SEED=1 in a .env file is ignored (only the command line counts)", () => {
  const dir = mkdtempSync(join(tmpdir(), "seed-guard-"));
  try {
    writeFileSync(join(dir, ".env"), `ALLOW_SEED=1\nDATABASE_URL=${FAKE_DB}\n`);
    const r = runSeed(undefined, dir, false);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Refused: seed:demo writes demo data to 127\.0\.0\.1/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with ALLOW_SEED=1 on the command line the guard lets it through (it then fails only on the unreachable test DB)", () => {
  const r = runSeed("1");
  assert.doesNotMatch(r.stderr, /Refused/);
  assert.notEqual(r.status, 0);
});
