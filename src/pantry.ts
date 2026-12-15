export interface Lot {
  id: string;
  product: string;
  expiresOn: string;
  quantity: number;
}

export type MovementType = "consumed" | "discarded";
export interface Movement {
  kind: MovementType;
  date?: string;
  product: string;
  quantity: number;
  allocations: { lotId: string; quantity: number }[];
}
export interface Pantry {
  lots: Lot[];
  movements: Movement[];
}

export const emptyPantry = (): Pantry => ({ lots: [], movements: [] });

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(instant) &&
    new Date(instant).toISOString().slice(0, 10) === value;
}

function requireQuantity(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0 || value > 1_000_000) {
    throw new Error("Quantidade precisa ser inteira, positiva e ate 1.000.000");
  }
}

/** The same product and lot names are accepted in stock, planning and reports. */
export function isValidName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 &&
    value.length <= 120 && !/[\u0000-\u001F\u007F]/.test(value) &&
    !/[\uD800-\uDFFF]/u.test(value);
}

function validName(value: string, label: string): void {
  if (!isValidName(value)) {
    throw new Error(label + " obrigatorio, ate 120 caracteres e sem controles ou Unicode incompleto");
  }
}

const MAX_LOTS = 5000;

export function registerLot(pantry: Pantry, lot: Lot): Pantry {
  if (!pantry || !Array.isArray(pantry.lots) || !Array.isArray(pantry.movements)) {
    throw new Error("Despensa invalida");
  }
  if (pantry.lots.length >= MAX_LOTS) throw new Error("Limite de 5000 lotes atingido");
  if (!lot || typeof lot !== "object") throw new Error("Lote invalido");
  validName(lot.id, "ID do lote");
  validName(lot.product, "Produto");
  requireQuantity(lot.quantity);
  if (!validDate(lot.expiresOn)) throw new Error("Validade invalida: use AAAA-MM-DD");
  const id = lot.id.trim();
  const product = lot.product.trim();
  if (pantry.lots.some(current => current.id === id)) {
    throw new Error("Lote duplicado: " + id);
  }
  return {
    lots: [...pantry.lots, { id, product, expiresOn: lot.expiresOn, quantity: lot.quantity }],
    movements: [...pantry.movements],
  };
}

/** Keep collation order, but break equivalent spellings by their exact ID. */
export function compareLotIds(a: string, b: string): number {
  return a.localeCompare(b) || (a < b ? -1 : a > b ? 1 : 0);
}

export function byExpiry(pantry: Pantry): Lot[] {
  return pantry.lots.filter(lot => lot.quantity > 0)
    .map(lot => ({ ...lot }))
    .sort((a, b) =>
      a.expiresOn.localeCompare(b.expiresOn) ||
      a.product.localeCompare(b.product) ||
      compareLotIds(a.id, b.id));
}

export function moveStock(
  pantry: Pantry, product: string, quantity: number, kind: MovementType, date?: string,
): Pantry {
  validName(product, "Produto");
  requireQuantity(quantity);
  if (kind !== "consumed" && kind !== "discarded") {
    throw new Error("Movimento deve ser consumed ou discarded");
  }
  if (date !== undefined && (typeof date !== "string" || !validDate(date))) {
    throw new Error("Data do movimento invalida: use AAAA-MM-DD");
  }
  const normalizedProduct = product.trim();
  const eligible = pantry.lots.filter(lot =>
    lot.product === normalizedProduct && lot.quantity > 0 &&
    (kind !== "consumed" || date === undefined || lot.expiresOn >= date))
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || compareLotIds(a.id, b.id));
  const available = eligible.reduce((sum, lot) => sum + lot.quantity, 0);
  if (available < quantity) {
    const detail = kind === "consumed" && date !== undefined ? " na data " + date : "";
    throw new Error("Estoque insuficiente" + detail + " para " + normalizedProduct);
  }
  let remaining = quantity;
  const selected = new Map<string, number>();
  for (const lot of eligible) {
    if (!remaining) break;
    const taken = Math.min(lot.quantity, remaining);
    selected.set(lot.id, taken);
    remaining -= taken;
  }
  const allocations = [...selected].map(([lotId, taken]) => ({ lotId, quantity: taken }));
  const lots = pantry.lots.map(lot => ({ ...lot, quantity: lot.quantity - (selected.get(lot.id) ?? 0) }));
  return {
    lots,
    movements: [...pantry.movements, {
      kind, product: normalizedProduct, quantity, allocations, ...(date === undefined ? {} : { date }),
    }],
  };
}

export function report(pantry: Pantry): { lots: Lot[]; movements: Movement[]; units: number } {
  const lots = byExpiry(pantry);
  return {
    lots,
    movements: pantry.movements.map(m => ({ ...m, allocations: m.allocations.map(a => ({ ...a })) })),
    units: lots.reduce((sum, lot) => sum + lot.quantity, 0),
  };
}
