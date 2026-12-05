const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');
const { emptyPantry, registerLot, moveStock } = require('../dist/pantry.js');

const lots = [
  { id: 'antes', product: 'Arroz', quantity: 2, expiresOn: '2026-11-07' },
  { id: 'hoje', product: 'Arroz', quantity: 3, expiresOn: '2026-11-08' },
  { id: 'depois', product: 'Arroz', quantity: 1, expiresOn: '2026-11-09' },
];
const date = '2026-11-08';
const pantry = () => lots.reduce(registerLot, emptyPantry());

test('dated consumption allocates first from eligible lots and does not change original', () => {
  const before = pantry();
  const after = moveStock(before, 'Arroz', 4, 'consumed', date);
  assert.deepEqual(after.movements[0].allocations,
    [{ lotId: 'hoje', quantity: 3 }, { lotId: 'depois', quantity: 1 }]);
  assert.equal(after.movements[0].date, date);
  assert.deepEqual(before, pantry());
  assert.throws(() => moveStock(before, 'Arroz', 5, 'consumed', date), /Estoque insuficiente na data/);
});

test('discard, legacy consumption and invalid dates remain distinct', () => {
  const before = pantry();
  assert.equal(moveStock(before, 'Arroz', 1, 'discarded', date).movements[0].allocations[0].lotId, 'antes');
  const legacy = moveStock(before, 'Arroz', 1, 'consumed').movements[0];
  assert.equal(legacy.allocations[0].lotId, 'antes');
  assert.equal(Object.hasOwn(legacy, 'date'), false);
  for (const invalid of ['', null, '2026-02-30', '08/11/2026']) {
    assert.throws(() => moveStock(before, 'Arroz', 1, 'discarded', invalid), /Data do movimento invalida/);
  }
});

test('CLI reports dated allocations or rejects the scenario without partial output', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pantry-date-'));
  try {
    const scenario = join(dir, 'scenario.json');
    const cmd = () => spawnSync(process.execPath, ['dist/cli.js', scenario],
      { encoding: 'utf8', timeout: 10_000 });
    const make = quantity => JSON.stringify({ lots, movements: [
      { product: 'Arroz', kind: 'consumed', quantity, date },
    ] });
    writeFileSync(scenario, make(1));
    const result = cmd();
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout).movements[0];
    assert.equal(out.date, date);
    assert.equal(out.allocations[0].lotId, 'hoje');

    const rejected = make(5);
    writeFileSync(scenario, rejected);
    const error = cmd();
    assert.equal(error.status, 2, error.stderr);
    assert.equal(error.stdout, '');
    assert.match(error.stderr, /Estoque insuficiente na data/);
    assert.equal(readFileSync(scenario, 'utf8'), rejected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
