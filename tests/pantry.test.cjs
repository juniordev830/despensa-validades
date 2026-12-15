const test = require("node:test");
const assert = require("node:assert/strict");
const { emptyPantry, registerLot, moveStock, byExpiry, report } = require("../dist/pantry.js");

const { planConsumption } = require("../dist/meal-plan.js");

const seed = () => {
  let p = emptyPantry();
  p = registerLot(p, { id: "later", product: "Arroz", expiresOn: "2027-04-01", quantity: 5 });
  p = registerLot(p, { id: "earlier", product: "Arroz", expiresOn: "2026-12-01", quantity: 3 });
  return p;
};

test("register two lots, consume earliest first, preserve ordering and history", () => {
  const original = seed();
  assert.deepEqual(byExpiry(original).map(l => l.id), ["earlier", "later"]);
  const changed = moveStock(original, "Arroz", 4, "consumed");
  assert.deepEqual(byExpiry(changed).map(l => [l.id, l.quantity]), [["later", 4]]);
  assert.equal(changed.lots.find(l => l.id === "earlier").quantity, 0);
  assert.deepEqual(changed.movements[0].allocations, [
    { lotId: "earlier", quantity: 3 },
    { lotId: "later", quantity: 1 },
  ]);
  assert.equal(report(changed).units, 4);
  assert.equal(report(original).units, 8);
});

test("insufficient stock does not corrupt original state", () => {
  const original = seed();
  assert.throws(() => moveStock(original, "Arroz", 9, "consumed"), /insuficiente/);
  assert.equal(report(original).units, 8);
});

test("discard has explicit movement type, no negative stock", () => {
  const next = moveStock(seed(), "Arroz", 8, "discarded");
  assert.equal(report(next).units, 0);
  assert.equal(next.movements[0].kind, "discarded");
  assert.throws(() => moveStock(next, "Arroz", 1, "consumed"), /insuficiente/);
});

test("reject duplicate lot, bad date, and non-positive or fractional quantity", () => {
  const p = seed();
  assert.throws(() => registerLot(p, {
    id: "earlier", product: "Outro", expiresOn: "2026-12-01", quantity: 3
  }), /duplicado/);
  assert.throws(() => registerLot(p, {
    id: "date", product: "Outro", expiresOn: "2026-02-30", quantity: 3
  }), /Validade/);
  assert.throws(() => moveStock(p, "Arroz", 0, "consumed"), /Quantidade/);
  assert.throws(() => moveStock(p, "Arroz", 1.5, "consumed"), /Quantidade/);
});

test("normalizes lot identifiers and product names consistently", () => {
  const pantry = seed();
  assert.throws(() => registerLot(pantry, {
    id: "  earlier  ", product: "Outro", expiresOn: "2026-12-01", quantity: 1
  }), /duplicado/);

  const changed = moveStock(pantry, "  Arroz  ", 2, "consumed");
  assert.equal(changed.movements[0].product, "Arroz");
  assert.deepEqual(changed.movements[0].allocations, [
    { lotId: "earlier", quantity: 2 }
  ]);
  assert.equal(report(pantry).units, 8);
  assert.equal(report(changed).units, 6);
});

test("same-expiry tie breaker is deterministic", () => {
  let p = emptyPantry();
  p = registerLot(p, { id: "z", product: "Feijao", expiresOn: "2026-12-01", quantity: 2 });
  p = registerLot(p, { id: "a", product: "Feijao", expiresOn: "2026-12-01", quantity: 2 });
  assert.equal(moveStock(p, "Feijao", 1, "consumed").movements[0].allocations[0].lotId, "a");
});

test("rejects control characters in lot identifiers and product names", () => {
  const original = seed();
  for (const field of ["id", "product"]) {
    const record = { id: "new", product: "Arroz", expiresOn: "2027-01-01", quantity: 1 };
    record[field] = "Texto\nInvalido";
    assert.throws(() => registerLot(original, record), /sem controles/);
  }
  assert.throws(() => moveStock(original, "Arroz\tExtra", 1, "consumed"), /sem controles/);
  assert.equal(report(original).units, 8);
});

test("rejects missing lot objects with a useful validation message", () => {
  assert.throws(() => registerLot(seed(), null), /Lote invalido/);
});

test("enforces a bounded number of inventory lots", () => {
  const p = emptyPantry();
  p.lots = Array.from({ length: 5000 }, (_, index) => ({
    id: "item-" + index, product: "Arroz", expiresOn: "2027-01-01", quantity: 1
  }));
  assert.throws(() => registerLot(p, {
    id: "additional", product: "Arroz", expiresOn: "2027-01-01", quantity: 1
  }), /5000/);
  assert.equal(p.lots.length, 5000);
});

test("rejects malformed pantry states before modifying lot records", () => {
  assert.throws(() => registerLot(null, {
    id: "a", product: "Arroz", expiresOn: "2027-01-01", quantity: 1
  }), /Despensa invalida/);
});

test("registers only the validated lot fields without mutating the input", () => {
  const input = Object.freeze({
    id: "  novo  ", product: "  Arroz  ", expiresOn: "2026-12-01", quantity: 3,
    internalNote: "Anotação fictícia",
  });
  const expected = { id: "novo", product: "Arroz", expiresOn: "2026-12-01", quantity: 3 };
  const pantry = registerLot(emptyPantry(), input);
  assert.deepEqual(pantry.lots, [expected]);
  assert.deepEqual(report(pantry).lots, [expected]);
  assert.equal(input.id, "  novo  ");
  assert.equal(input.internalNote, "Anotação fictícia");
});

test("equivalent Unicode identifiers have a stable FEFO tie breaker", () => {
  const composed = "caf\u00e9";
  const decomposed = "cafe\u0301";
  assert.equal(composed.localeCompare(decomposed), 0);
  for (const ids of [[composed, decomposed], [decomposed, composed]]) {
    const inventory = ids.reduce((state, id) => registerLot(state, {
      id, product: "Café", expiresOn: "2026-12-01", quantity: 1,
    }), emptyPantry());
    const unchanged = JSON.stringify(inventory);
    assert.deepEqual(byExpiry(inventory).map(lot => lot.id), [decomposed, composed]);
    for (const kind of ["consumed", "discarded"]) {
      const result = moveStock(inventory, "Café", 1, kind, "2026-11-30");
      assert.equal(result.movements[0].allocations[0].lotId, decomposed);
    }
    const plan = planConsumption(inventory, [
      { product: "Café", date: "2026-11-30", units: 1 },
    ], "2026-11-30");
    assert.equal(plan.demands[0].allocations[0].lotId, decomposed);
    assert.equal(JSON.stringify(inventory), unchanged);
  }
});

test("rejects incomplete Unicode in lot and movement names while preserving valid emoji", () => {
  const original = registerLot(emptyPantry(),
    { id: "lote 🚲", product: "Açaí 🚲", expiresOn: "2026-12-01", quantity: 3 });
  const snapshot = JSON.stringify(original);
  const lot = { id: "extra", product: "Arroz", expiresOn: "2026-12-01", quantity: 1 };
  assert.throws(() => registerLot(original, { ...lot, id: "lote\uD800" }), /ID do lote/);
  assert.throws(() => registerLot(original, { ...lot, product: "Arroz\uDFFF" }), /Produto/);
  assert.throws(() => moveStock(original, "Açaí\uD800", 1, "consumed"), /Unicode/);
  const moved = moveStock(original, "Açaí 🚲", 1, "consumed");
  assert.equal(moved.lots[0].quantity, 2);
  assert.equal(moved.movements[0].allocations[0].lotId, "lote 🚲");
  assert.equal(JSON.stringify(original), snapshot);
});
