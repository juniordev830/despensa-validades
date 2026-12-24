const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const cli = path.join(__dirname, "../dist/cli.js");

function run(file, ...flags) {
  return spawnSync(process.execPath, [cli, file, ...flags], { encoding: "utf8", timeout: 10000 });
}

test("standalone help needs no scenario and distinguishes missing input", () => {
  for (const flag of ["--help", "-h"]) {
    const help = run(flag);
    assert.equal(help.status, 0, help.stderr);
    assert.equal(help.stderr, "");
    for (const option of ["--validate-only", "--expiry-only", "--restock", "--plan"]) {
      assert.ok(help.stdout.includes(option));
    }
  }
  const missing = spawnSync(process.execPath, [cli], { encoding: "utf8", timeout: 10000 });
  assert.equal(missing.status, 2);
  assert.equal(missing.stdout, "");
  assert.match(missing.stderr, /Uso:/);
});

test("CLI exposes product risk with expiry window and preserves legacy output", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-cli-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  fs.writeFileSync(file, JSON.stringify({ lots: [
    { id: "a", product: "Arroz", expiresOn: "2026-11-07", quantity: 2 },
    { id: "b", product: "Arroz", expiresOn: "2026-11-09", quantity: 3 }
  ], movements: [] }));
  const legacy = run(file);
  assert.equal(legacy.status, 0, legacy.stderr);
  assert.equal(JSON.parse(legacy.stdout).productRisk, undefined);
  const result = run(file, "--as-of=2026-11-08", "--window=1");
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.equal(data.productRisk.totalAtRiskUnits, 5);
  assert.deepEqual(data.productRisk.products, [
    { product: "Arroz", expiredUnits: 2, expiringUnits: 3, freshUnits: 0, totalUnits: 5 }
  ]);
});

test("CLI rejects oversized JSON, invalid UTF-8 and directories", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-input-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "large.json");
  fs.writeFileSync(file, Buffer.alloc(5 * 1024 * 1024 + 1, 32));
  const oversized = run(file);
  assert.equal(oversized.status, 2);
  assert.match(oversized.stderr, /5 MiB/);
  assert.equal(oversized.stdout, "");
  fs.writeFileSync(file, Buffer.from([0xc3, 0x28]));
  const invalid = run(file);
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  const directory = run(dir);
  assert.equal(directory.status, 2);
  assert.equal(directory.stdout, "");
});

test("CLI emits only aggregated risk when requested", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-risk-only-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  const input = JSON.stringify({ lots: [
    { id: "lote-local-a", product: "Arroz", expiresOn: "2026-11-07", quantity: 2 },
    { id: "lote-local-b", product: "Arroz", expiresOn: "2026-11-09", quantity: 3 },
  ], movements: [{ kind: "discarded", product: "Arroz", quantity: 1 }] });
  fs.writeFileSync(file, input);
  const full = run(file, "--as-of=2026-11-08", "--window=1");
  assert.equal(full.status, 0, full.stderr);
  const result = run(file, "--product-risk-only", "--as-of=2026-11-08", "--window=1");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), JSON.parse(full.stdout).productRisk);
  assert.equal(JSON.parse(result.stdout).totalAtRiskUnits, 4);
  assert.doesNotMatch(result.stdout, /lote-local|movements|allocations/);
  assert.equal(fs.readFileSync(file, "utf8"), input);
});

test("CLI requires a date and rejects conflicting or duplicate risk-only options", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-risk-flags-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  fs.writeFileSync(file, JSON.stringify({ lots: [], movements: [] }));
  const date = "--as-of=2026-11-08";
  for (const [flags, message] of [
    [["--product-risk-only"], /Informe --as-of/],
    [[date, "--product-risk-only", "--restock=regras.json"], /nao pode ser usada/],
    [[date, "--product-risk-only", "--plan=demandas.json"], /nao pode ser usada/],
    [[date, "--product-risk-only", "--product-risk-only"], /duplicada/],
  ]) {
    const result = run(file, ...flags);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
  }
  const empty = run(file, date, "--product-risk-only");
  assert.equal(empty.status, 0, empty.stderr);
  assert.deepEqual(JSON.parse(empty.stdout).products, []);
});

test("CLI omits unsupported lot metadata in inventory and expiry reports", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-lot-shape-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  const input = JSON.stringify({ lots: [
    { id: "lote-1", product: "Arroz", expiresOn: "2026-11-08", quantity: 4,
      internalNote: "Anotação fictícia" }
  ], movements: [{ kind: "discarded", product: "Arroz", quantity: 1 }] });
  fs.writeFileSync(file, input);
  const expected = { id: "lote-1", product: "Arroz", expiresOn: "2026-11-08", quantity: 3 };
  const plain = run(file);
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(JSON.parse(plain.stdout).lots, [expected]);

  const dated = run(file, "--as-of=2026-11-08", "--window=0");
  assert.equal(dated.status, 0, dated.stderr);
  const output = JSON.parse(dated.stdout);
  assert.deepEqual(output.lots, [expected]);
  assert.deepEqual(output.expiry.entries, [{ ...expected, daysUntilExpiry: 0, status: "due_soon" }]);
  assert.equal(output.productRisk.totalAtRiskUnits, 3);
  assert.equal(fs.readFileSync(file, "utf8"), input);
});

test("CLI locates the invalid lot without emitting a partial report", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-lot-row-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  const validLot = { id: "lote-a", product: "Arroz", expiresOn: "2026-11-08", quantity: 4 };
  for (const [invalidLot, reason] of [
    [null, /Lote 2: Lote invalido/],
    [{ ...validLot, id: "lote-b", expiresOn: "2026-02-30" }, /Lote 2: Validade invalida/],
    [{ ...validLot, id: " lote-a " }, /Lote 2: Lote duplicado/],
  ]) {
    const input = JSON.stringify({ lots: [validLot, invalidLot], movements: [] });
    fs.writeFileSync(file, input);
    const result = run(file);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, reason);
    assert.equal(fs.readFileSync(file, "utf8"), input);
  }
  const repaired = JSON.stringify({
    lots: [validLot, { ...validLot, id: "lote-b" }], movements: [],
  });
  fs.writeFileSync(file, repaired);
  const result = run(file);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).units, 8);
  assert.equal(fs.readFileSync(file, "utf8"), repaired);
});

test("CLI locates the invalid movement and rebuilds after the input is corrected", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-movement-row-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  const scenario = { lots: [
    { id: "lote-a", product: "Arroz", expiresOn: "2026-11-08", quantity: 4 },
  ], movements: [{ kind: "discarded", product: "Arroz", quantity: 1 }, null] };
  for (const [invalidRecord, reason] of [
    [null, /Movimento 2: esperado um objeto/],
    [{ kind: "discarded", product: "Arroz", quantity: 4 }, /Movimento 2: Estoque insuficiente/],
  ]) {
    scenario.movements[1] = invalidRecord;
    const input = JSON.stringify(scenario);
    fs.writeFileSync(file, input);
    const invalid = run(file);
    assert.equal(invalid.status, 2, invalid.stderr);
    assert.equal(invalid.stdout, "");
    assert.match(invalid.stderr, reason);
    assert.equal(fs.readFileSync(file, "utf8"), input);
  }
  scenario.movements[1] = { kind: "discarded", product: "Arroz", quantity: 2 };
  const input = JSON.stringify(scenario);
  fs.writeFileSync(file, input);
  const corrected = run(file);
  assert.equal(corrected.status, 0, corrected.stderr);
  const report = JSON.parse(corrected.stdout);
  assert.equal(report.units, 1);
  assert.deepEqual(report.movements.map(m => m.quantity), [1, 2]);
  assert.equal(fs.readFileSync(file, "utf8"), input);
});


test("CLI exports only the lot-level expiry report on request", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-expiry-only-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  const input = JSON.stringify({ lots: [
    { id: "a", product: "Arroz", expiresOn: "2026-11-07", quantity: 2 },
    { id: "b", product: "Arroz", expiresOn: "2026-11-08", quantity: 3 },
    { id: "c", product: "Feijão", expiresOn: "2026-11-09", quantity: 4 }
  ], movements: [{ product: "Arroz", quantity: 1, kind: "discarded" }] });
  fs.writeFileSync(file, input);
  const date = "--as-of=2026-11-08";
  const full = run(file, date, "--window=0");
  const expiry = run(file, date, "--window=0", "--expiry-only");
  assert.equal(full.status, 0, full.stderr);
  assert.equal(expiry.status, 0, expiry.stderr);
  const actual = JSON.parse(expiry.stdout);
  assert.deepEqual(actual, JSON.parse(full.stdout).expiry);
  assert.deepEqual(actual.unitsByStatus, { expired: 1, due_soon: 3, fresh: 4 });
  assert.equal(fs.readFileSync(file, "utf8"), input);
  for (const [flags, message] of [
    [[], /Informe --as-of/],
    [[date, "--expiry-only"], /duplicada/],
    [[date, "--product-risk-only"], /incompatíveis/],
    [[date, "--restock=regras.json"], /incompatível/],
    [[date, "--plan=demandas.json"], /incompatível/],
  ]) {
    const rejected = run(file, "--expiry-only", ...flags);
    assert.equal(rejected.status, 2);
    assert.equal(rejected.stdout, "");
    assert.match(rejected.stderr, message);
  }
});

test("CLI exports only the replenishment suggestions when requested", () => {
  const file = path.join(__dirname, "../examples/scenario.json");
  const rules = path.join(__dirname, "../examples/restock-rules.json");
  const original = fs.readFileSync(file, "utf8");
  const flags = ["--as-of=2026-11-08", "--restock=" + rules];
  const full = run(file, ...flags);
  const focused = run(file, "--restock-only", ...flags);
  assert.equal(full.status, 0, full.stderr);
  assert.equal(focused.status, 0, focused.stderr);
  assert.deepEqual(JSON.parse(focused.stdout), JSON.parse(full.stdout).restock);
  assert.doesNotMatch(focused.stdout, /"lots"|"movements"|"expiry"|"productRisk"/);
  assert.equal(fs.readFileSync(file, "utf8"), original);
});

test("CLI rejects incomplete or conflicting replenishment-only options", () => {
  const file = path.join(__dirname, "../examples/scenario.json");
  const date = "--as-of=2026-11-08";
  const rules = "--restock=" + path.join(__dirname, "../examples/restock-rules.json");
  for (const [flags, message] of [
    [[rules], /Informe --as-of/],
    [[date], /Informe --restock/],
    [[date, rules, "--window=1"], /incompatível/],
    [[date, rules, "--expiry-only"], /incompatível/],
    [[date, rules, "--product-risk-only"], /incompatível/],
    [[date, rules, "--plan=demandas.json"], /incompatível/],
    [[date, rules, "--restock-only"], /duplicada/],
  ]) {
    const result = run(file, "--restock-only", ...flags);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
  }
});

test("CLI exports just the simulated consumption plan without changing the inputs", () => {
  const file = path.join(__dirname, "../examples/scenario.json");
  const demands = path.join(__dirname, "../examples/consumption-demands.json");
  const originals = [file, demands].map(input => fs.readFileSync(input));
  const date = "--as-of=2026-11-08";
  const plan = "--plan=" + demands;
  const full = run(file, date, plan);
  const focused = run(file, "--plan-only", date, plan);
  assert.equal(full.status, 0, full.stderr);
  assert.equal(focused.status, 0, focused.stderr);
  assert.deepEqual(JSON.parse(focused.stdout), JSON.parse(full.stdout).consumptionPlan);
  assert.doesNotMatch(focused.stdout, /"movements"|"expiry"|"productRisk"|"restock"/);
  assert.deepEqual([file, demands].map(input => fs.readFileSync(input)), originals);

  for (const [flags, message] of [
    [[], /Informe --as-of/],
    [[date], /Informe --plan/],
    [[date, plan, "--window=0"], /incompatível/],
    [[date, plan, "--restock=regras.json"], /incompatível/],
    [[date, plan, "--expiry-only"], /incompatível/],
    [[date, plan, "--product-risk-only"], /incompatível/],
    [[date, plan, "--restock-only"], /incompatível/],
    [[date, plan, "--plan-only"], /duplicada/],
  ]) {
    const rejected = run(file, "--plan-only", ...flags);
    assert.equal(rejected.status, 2);
    assert.equal(rejected.stdout, "");
    assert.match(rejected.stderr, message);
  }
});


test("CLI rejects product names with control characters in consumption and restock inputs", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-product-name-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const scenario = path.join(__dirname, "../examples/scenario.json");
  const input = path.join(dir, "input.json");
  const date = "--as-of=2026-11-08";
  for (const product of ["\tArroz", "Arroz\n", "Ar\u0000roz", "Arroz\u007f"]) {
    for (const [kind, data, error] of [
      ["plan", { product, date: "2026-11-09", units: 1 }, /Demanda invalida na posicao 1/],
      ["restock", { product, minimumUnits: 1, targetUnits: 2 }, /Produto de reposicao invalido/],
    ]) {
      const original = JSON.stringify([data]);
      fs.writeFileSync(input, original);
      const result = run(scenario, date, "--" + kind + "=" + input, "--" + kind + "-only");
      assert.equal(result.status, 2, result.stderr);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, error);
      assert.equal(fs.readFileSync(input, "utf8"), original);
    }
  }
});

test("expiry-only can share one status without exposing other lot entries", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-expiry-status-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  const input = JSON.stringify({ lots: [
    { id: "old", product: "Fictício A", expiresOn: "2026-12-29", quantity: 2 },
    { id: "today", product: "Fictício B", expiresOn: "2026-12-30", quantity: 3 },
    { id: "future", product: "Fictício C", expiresOn: "2026-12-31", quantity: 5 },
  ], movements: [] });
  fs.writeFileSync(file, input);
  const date = "--as-of=2026-12-30";
  const flags = [date, "--window=0", "--expiry-only"];
  const result = run(file, ...flags, "--expiry-status=due_soon");
  assert.equal(result.status, 0, result.stderr);
  const selected = JSON.parse(result.stdout);
  assert.deepEqual(selected.entries.map(item => item.id), ["today"]);
  assert.deepEqual(selected.lotsByStatus, { expired: 0, due_soon: 1, fresh: 0 });
  assert.deepEqual(selected.unitsByStatus, { expired: 0, due_soon: 3, fresh: 0 });
  assert.equal(JSON.parse(run(file, ...flags).stdout).entries.length, 3);
  assert.deepEqual(JSON.parse(run(file, date, "--expiry-only", "--expiry-status=fresh").stdout).entries, []);
  for (const [args, message] of [
    [[date, "--expiry-status=expired"], /exige --expiry-only/],
    [[date, "--expiry-only", "--expiry-status=bad"], /expired, due_soon ou fresh/],
    [[date, "--expiry-only", "--expiry-status=fresh", "--expiry-status=fresh"], /duplicada/],
  ]) {
    const failure = run(file, ...args);
    assert.equal(failure.status, 2);
    assert.equal(failure.stdout, "");
    assert.match(failure.stderr, message);
  }
  assert.equal(fs.readFileSync(file, "utf8"), input);
});

test("restock-only can emit only positive purchase quantities", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-reorder-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const scenario = path.join(dir, "scenario.json");
  const rules = path.join(dir, "rules.json");
  const data = JSON.stringify({ lots: [
    { id: "1", product: "Arroz Fictício", expiresOn: "2027-01-08", quantity: 3 },
  ], movements: [] });
  fs.writeFileSync(scenario, data);
  const policy = JSON.stringify([
    { product: "Arroz Fictício", minimumUnits: 3, targetUnits: 8 },
    { product: "Feijão Fictício", minimumUnits: 1, targetUnits: 4 },
  ]);
  fs.writeFileSync(rules, policy);
  const flags = ["--as-of=2027-01-01", "--restock=" + rules];
  const focused = run(scenario, ...flags, "--restock-only", "--only-orders");
  assert.equal(focused.status, 0, focused.stderr);
  const result = JSON.parse(focused.stdout);
  assert.deepEqual(result.suggestions.map(item => [item.product, item.orderUnits]), [["Feijão Fictício", 4]]);
  assert.equal(result.totalOrderUnits, 4);
  assert.equal(JSON.parse(run(scenario, ...flags, "--restock-only").stdout).suggestions.length, 2);

  for (const extra of [["--only-orders"], ["--only-orders", "--only-orders"]]) {
    const invalid = run(scenario, ...flags, ...extra);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, "");
    assert.match(invalid.stderr, /exige --restock-only|duplicada/);
  }
  assert.equal(fs.readFileSync(scenario, "utf8"), data);
  assert.equal(fs.readFileSync(rules, "utf8"), policy);
});

test("CLI exports only simulated shortages without lot details", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-shortages-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const scenario = path.join(__dirname, "../examples/scenario.json");
  const demandFile = path.join(dir, "demand.json");
  fs.writeFileSync(demandFile, JSON.stringify([
    { product: "Arroz", date: "2026-11-10", units: 20 },
    { product: "Feijao", date: "2026-11-09", units: 1 },
  ]));
  const originals = [scenario, demandFile].map(input => fs.readFileSync(input));
  const flags = ["--as-of=2026-11-08", "--plan=" + demandFile, "--plan-only"];
  const result = run(scenario, ...flags, "--shortages-only");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    asOf: "2026-11-08",
    totalMissing: 13,
    demands: [{ product: "Arroz", date: "2026-11-10", missing: 13 }],
  });
  assert.deepEqual([scenario, demandFile].map(input => fs.readFileSync(input)), originals);
  const covered = path.join(__dirname, "../examples/consumption-demands.json");
  const empty = run(scenario, flags[0], "--plan=" + covered, "--plan-only", "--shortages-only");
  assert.equal(empty.status, 0, empty.stderr);
  assert.deepEqual(JSON.parse(empty.stdout), { asOf: "2026-11-08", totalMissing: 0, demands: [] });
  const shortage = run(scenario, ...flags, "--shortages-only", "--fail-on-shortage");
  assert.equal(shortage.status, 1, shortage.stderr);
  assert.equal(shortage.stdout, result.stdout);
  const enough = run(scenario, flags[0], "--plan=" + covered, "--plan-only", "--fail-on-shortage");
  assert.equal(enough.status, 0, enough.stderr);
  assert.equal(JSON.parse(enough.stdout).totalMissing, 0);
  for (const invalidFlags of [
    [...flags.slice(0, 2), "--fail-on-shortage"],
    [...flags, "--fail-on-shortage", "--fail-on-shortage"],
  ]) {
    const rejected = run(scenario, ...invalidFlags);
    assert.equal(rejected.status, 2, rejected.stderr);
    assert.equal(rejected.stdout, "");
  }
  assert.deepEqual([scenario, demandFile].map(input => fs.readFileSync(input)), originals);
  const invalid = run(scenario, ...flags.slice(0, 2), "--shortages-only");
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  assert.match(invalid.stderr, /exige --plan-only/);
});

test("CLI exports expiry counts without identifying lots or products", () => {
  const file = path.join(__dirname, "../examples/scenario.json");
  const flags = ["--as-of=2026-11-08", "--expiry-only", "--expiry-status=fresh"];
  const full = run(file, ...flags);
  assert.equal(full.status, 0, full.stderr);
  const { entries, ...expected } = JSON.parse(full.stdout);
  assert.ok(entries.length > 0);
  const result = run(file, ...flags, "--counts-only");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), expected);
  assert.doesNotMatch(result.stdout, /arroz|feij/i);

  for (const invalid of [["--as-of=2026-11-08", "--counts-only"], [...flags, "--counts-only", "--counts-only"]]) {
    const failure = run(file, ...invalid);
    assert.equal(failure.status, 2);
    assert.equal(failure.stdout, "");
    assert.match(failure.stderr, /--counts-only/);
  }
});

test("CLI expiry product filter composes with status and anonymous counts", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-expiry-product-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  const source = JSON.stringify({ lots: [
    { id: "a", product: "Café", expiresOn: "2026-11-09", quantity: 2 },
    { id: "b", product: "Café", expiresOn: "2026-11-10", quantity: 3 },
    { id: "c", product: "Arroz", expiresOn: "2026-11-09", quantity: 9 },
  ], movements: [] });
  fs.writeFileSync(file, source);
  const base = ["--as-of=2026-11-08", "--window=1", "--expiry-only"];
  const report = run(file, ...base, "--expiry-product= Café ");
  assert.equal(report.status, 0, report.stderr);
  assert.deepEqual(JSON.parse(report.stdout).entries.map(lot => lot.id), ["a", "b"]);
  const counts = run(file, ...base, "--expiry-product=Café", "--expiry-status=due_soon", "--counts-only");
  assert.equal(counts.status, 0, counts.stderr);
  assert.deepEqual(JSON.parse(counts.stdout), {
    asOf: "2026-11-08", windowDays: 1,
    lotsByStatus: { expired: 0, due_soon: 1, fresh: 0 },
    unitsByStatus: { expired: 0, due_soon: 2, fresh: 0 },
  });
  const missing = run(file, ...base, "--expiry-product=café");
  assert.equal(missing.status, 0, missing.stderr);
  assert.deepEqual(JSON.parse(missing.stdout).entries, []);
  for (const flags of [["--expiry-product=Café"], [...base, "--expiry-product= "],
      [...base, "--expiry-product=Café", "--expiry-product=Arroz"]]) {
    const error = run(file, ...flags);
    assert.equal(error.status, 2);
    assert.equal(error.stdout, "");
  }
  assert.equal(fs.readFileSync(file, "utf8"), source);
});

test("CLI validates a scenario without publishing inventory or movement details", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-validate-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "scenario.json");
  const scenario = {
    lots: [{ id: "lote-teste", product: "Arroz", expiresOn: "2026-12-31", quantity: 2 }],
    movements: [{ product: "Arroz", quantity: 1, kind: "consumed" }],
  };
  const original = JSON.stringify(scenario);
  fs.writeFileSync(file, original);
  const valid = run(file, "--validate-only");
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(valid.stderr, "");
  assert.deepEqual(JSON.parse(valid.stdout), { valid: true });
  assert.equal(fs.readFileSync(file, "utf8"), original);

  for (const flags of [["--validate-only"], ["--as-of=2026-12-15"]]) {
    const incompatible = run(file, "--validate-only", ...flags);
    assert.equal(incompatible.status, 2);
    assert.equal(incompatible.stdout, "");
    assert.match(incompatible.stderr, /--validate-only/);
  }

  scenario.movements[0].quantity = 3;
  const invalidInput = JSON.stringify(scenario);
  fs.writeFileSync(file, invalidInput);
  const invalid = run(file, "--validate-only");
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  assert.match(invalid.stderr, /Movimento 1:/);
  assert.equal(fs.readFileSync(file, "utf8"), invalidInput);
});

test("CLI input failures do not disclose file paths or malformed JSON", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-private-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const marker = "PRIVATE_FIXTURE_83";
  const scenario = path.join(dir, marker + ".json");
  const valid = '{"lots":[],"movements":[]}';
  const malformed = '{"lots":[' + marker + '],"movements":[]}';
  fs.writeFileSync(scenario, malformed);
  for (const [file, flags, reason] of [
    [scenario, ["--validate-only"], /JSON inválido/],
    [path.join(dir, marker + "-missing.json"), [], /arquivo de entrada/],
  ]) {
    const result = run(file, ...flags);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, new RegExp(marker.slice(0, 8)));
    assert.match(result.stderr, reason);
  }
  assert.equal(fs.readFileSync(scenario, "utf8"), malformed);
  fs.writeFileSync(scenario, valid);
  const auxiliary = path.join(dir, "aux.json");
  fs.writeFileSync(auxiliary, malformed);
  for (const mode of ["restock", "plan"]) {
    const result = run(scenario, "--as-of=2026-12-31", "--" + mode + "=" + auxiliary);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, new RegExp(marker.slice(0, 8)));
    assert.match(result.stderr, /JSON inválido/);
    assert.equal(fs.readFileSync(auxiliary,"utf8"), malformed);
  }
  const duplicated = JSON.stringify([
    {product: marker, minimumUnits: 1, targetUnits: 2},
    {product: marker, minimumUnits: 1, targetUnits: 2},
  ]);
  fs.writeFileSync(auxiliary, duplicated);
  const repeat = run(scenario, "--as-of=2026-12-31", "--restock=" + auxiliary);
  assert.equal(repeat.status, 2);
  assert.equal(repeat.stdout, "");
  assert.match(repeat.stderr, /Regra duplicada na posicao 2/);
  assert.doesNotMatch(repeat.stderr, new RegExp(marker));
  assert.equal(fs.readFileSync(auxiliary, "utf8"), duplicated);
  assert.equal(fs.readFileSync(scenario,"utf8"),valid);
});

test("validation errors locate records without exposing private identifiers or names", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"pantry-redact-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,"scenario.json");
  const marker = "PRIVATE_LOT_83";
  const lot = {id:marker,product:marker,expiresOn:"2027-01-01",quantity:1};
  for (const [scenario,reason] of [
    [{lots:[lot,lot],movements:[]},/Lote 2: Lote duplicado/],
    [{lots:[lot],movements:[{product:marker,kind:"consumed",quantity:2,date:"2026-12-31"}]},/Movimento 1: Estoque insuficiente na data/],
  ]) {
    const input = JSON.stringify(scenario);
    fs.writeFileSync(file,input);
    const result=run(file,"--validate-only");
    assert.equal(result.status,2);
    assert.equal(result.stdout,"");
    assert.match(result.stderr,reason);
    assert.doesNotMatch(result.stderr,new RegExp(marker.slice(0, 8)));
    assert.equal(fs.readFileSync(file,"utf8"),input);
  }
});

test("CLI rejects duplicate JSON names, including escaped names, without exposing data", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-duplicate-json-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "PRIVATE_FILE.json");
  const aux = path.join(dir, "PRIVATE_AUX.json");
  const hash = p => require("node:crypto").createHash("sha256").update(fs.readFileSync(p)).digest("hex");
  const scenarios = [
    '{"lots":[],"lots":[],"movements":[]}',
    '{"lots":[{"id":"x","product":"p","expiresOn":"2027-01-01","quantity":1,"quantity":2}],"movements":[]}',
    '{"lots":[],"movements":[],"PRIVATE_KEY":1,"PRIVATE_\\u004bEY":2}',
    '{"lots":[],"movements":[],"unknown":{"__proto__":1,"__proto__":2}}',
  ];
  for (const input of scenarios) {
    fs.writeFileSync(file, input);
    const before = hash(file), result = run(file, "--validate-only");
    assert.equal(result.status, 2, result.stdout);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /chave JSON duplicada/i);
    assert.doesNotMatch(result.stderr, /PRIVATE|quantity|__proto__/);
    assert.equal(hash(file), before);
  }
  fs.writeFileSync(file, '{"lots":[],"movements":[]}');
  for (const mode of ["restock", "plan"]) {
    fs.writeFileSync(aux, '[{"product":"p","product":"PRIVATE_KEY"}]');
    const before = hash(aux), result = run(file, "--as-of=2027-01-01", `--${mode}=${aux}`);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /chave JSON duplicada/i);
    assert.doesNotMatch(result.stderr, /PRIVATE|product/);
    assert.equal(hash(aux), before);
  }
  // Names in separate objects and punctuation inside escaped strings are not duplicates.
  fs.writeFileSync(file, JSON.stringify({lots:[{id:"a",product:'p"x:{',expiresOn:"2027-01-01",quantity:1}, {id:"b", product:'p"x:{',expiresOn:"2027-01-01",quantity:2}], movements:[]}));
  assert.deepEqual(JSON.parse(run(file,"--validate-only").stdout), {valid:true});
});

test("CLI bounds JSON nesting and movement work before processing", t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"pantry-input-work-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"scenario.json");
  fs.writeFileSync(file, '{"lots":[],"movements":[],"extra":'+ '['.repeat(64)+'0'+']'.repeat(64)+'}');
  let result=run(file,"--validate-only");
  assert.equal(result.status,2);
  assert.equal(result.stdout, "");
  assert.match(result.stderr,/profundidade JSON/i);
  const scenario={lots:[{id:"a",product:"p",quantity:6000,expiresOn:"2027-01-01"}],movements:Array.from({length:5001},()=>({product:"p",quantity:1,kind:"consumed"}))};
  fs.writeFileSync(file,JSON.stringify(scenario));
  result=run(file,"--validate-only");
  assert.equal(result.status,2);
  assert.equal(result.stdout, "");
  assert.match(result.stderr,/5000 movimentos/);
  scenario.movements.pop();
  fs.writeFileSync(file,JSON.stringify(scenario));
  result=run(file,"--validate-only");
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout),{valid:true});
});
