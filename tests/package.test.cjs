const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");

const root = path.join(__dirname, "..");
const npm = process.env.npm_execpath;
const digest = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function exec(args, cwd, env = process.env) {
  const result = spawnSync(process.execPath, args, { cwd, env, encoding: "utf8", timeout: 60000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test("release tarball reproducibly includes executable CLI and license; clean offline install", t => {
  assert.ok(npm, "Execute via npm test");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-package-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, npm_config_cache: path.join(dir, "cache"), npm_config_offline: "true" };
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(manifest.license, "MIT");
  assert.equal(manifest.bin["despensa-validades"], "dist/cli.js");
  assert.deepEqual(manifest.dependencies ?? {}, {});
  const archives = [];
  for (const name of ["first", "second"]) {
    const out = path.join(dir, name);
    fs.mkdirSync(out);
    const [pack] = JSON.parse(exec([npm, "pack", "--offline", "--ignore-scripts", "--json", "--pack-destination", out], root, env));
    assert.deepEqual(pack.files.filter(f => f.path.startsWith("dist/")).map(f => f.path).sort(),
      ["cli", "expiry", "meal-plan", "pantry", "product-risk", "restock"].map(n => "dist/" + n + ".js").sort());
    assert.ok(pack.files.some(f => f.path === "LICENSE"));
    assert.ok(pack.files.every(f => /^(dist\/|examples\/|src\/|docs\/|LICENSE$|README\.md$|CHANGELOG\.md$|package\.json$|tsconfig\.json$)/.test(f.path)));
    archives.push(path.join(out, pack.filename));
  }
  assert.equal(digest(archives[0]), digest(archives[1]));
  const consumer = path.join(dir, "consumer");
  fs.mkdirSync(consumer);
  fs.writeFileSync(path.join(consumer, "package.json"), '{"name":"fixture-consumer","version":"0.0.1","private":true}');
  exec([npm, "install", "--offline", "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund", archives[0]], consumer, env);
  const installed = path.join(consumer, "node_modules", "despensa-validades");
  const binary = path.join(installed, "dist", "cli.js");
  assert.match(fs.readFileSync(binary, "utf8"), /^#!\/usr\/bin\/env node/);
  assert.equal(fs.existsSync(path.join(consumer, "node_modules", "typescript")), false);
  const example = path.join(installed, "examples", "scenario.json");
  const original = digest(example);
  const help = exec([npm, "exec", "--offline", "--no", "--", "despensa-validades", "--help"], consumer, env);
  assert.match(help, /--validate-only/);
  assert.deepEqual(JSON.parse(exec([binary, example, "--validate-only"], consumer)), { valid: true });
  const report = exec([binary, example, "--as-of=2026-11-08"], consumer);
  assert.deepEqual(JSON.parse(report), JSON.parse(exec([path.join(root, "dist", "cli.js"), example, "--as-of=2026-11-08"], consumer)));
  const restock = path.join(installed, "examples", "restock-rules.json");
  const demands = path.join(installed, "examples", "consumption-demands.json");
  const hashes = [restock, demands].map(digest);
  for (const flags of [
    ["--as-of=2026-11-08", "--expiry-only", "--counts-only"],
    ["--as-of=2026-11-08", "--restock=" + restock, "--restock-only"],
    ["--as-of=2026-11-08", "--plan=" + demands, "--plan-only"],
  ]) {
    const packaged = JSON.parse(exec([binary, example, ...flags], consumer));
    const source = JSON.parse(exec([path.join(root, "dist", "cli.js"), example, ...flags], consumer));
    assert.deepEqual(packaged, source);
  }
  assert.deepEqual([restock, demands].map(digest), hashes);
  assert.equal(digest(example), original);
});
