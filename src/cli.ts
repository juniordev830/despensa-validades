#!/usr/bin/env node
import { emptyPantry, moveStock, registerLot, report, Lot, MovementType, isValidName } from "./pantry";
import { expiryReport, ExpiryStatus } from "./expiry";
import { summarizeProductExpiryRisk } from "./product-risk";
import { restockReport, RestockRule } from "./restock";
import { planConsumption, PlannedDemand } from "./meal-plan";

declare const require: (name: string) => any;
declare const process: {
  argv: string[];
  stdout: { write(value: string): void };
  stderr: { write(value: string): void };
  exitCode: number;
};
const fs = require("node:fs");

class InputError extends Error {}

// JSON.parse silently keeps the last member with a repeated name. Scan JSON
// strings and container boundaries first, comparing decoded names per object.
// The native parser still validates the complete JSON grammar.
function rejectAmbiguousJson(content: string): void {
  const containers: (Set<string> | null)[] = [];
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === "{" || ch === "[") {
      if (containers.length >= 64) throw new InputError("Limite de profundidade JSON: 64");
      containers.push(ch === "{" ? new Set<string>() : null);
    } else if (ch === "}" || ch === "]") {
      containers.pop();
    } else if (ch === '"') {
      const start = i++;
      while (i < content.length && content[i] !== '"') {
        if (content[i] === "\\") i++;
        i++;
      }
      let next = i + 1;
      while (next < content.length && /[ \t\r\n]/.test(content[next])) next++;
      const keys = containers[containers.length - 1];
      if (keys && content[next] === ":") {
        const key = JSON.parse(content.slice(start, i + 1)) as string;
        if (keys.has(key)) throw new InputError("Chave JSON duplicada no arquivo de entrada");
        keys.add(key);
      }
    }
  }
}

function readJson(path: string): unknown {
  const maxBytes = 5 * 1024 * 1024;
  let raw: Uint8Array;
  try {
    const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile()) throw new InputError("Entrada precisa ser arquivo regular");
      if (stat.size > maxBytes) throw new InputError("JSON excede 5 MiB");
      const data = new Uint8Array(maxBytes + 1);
      let used = 0;
      while (used < data.length) {
        const count = fs.readSync(fd, data, used, data.length - used, null);
        if (count === 0) break;
        used += count;
      }
      if (used > maxBytes) throw new InputError("JSON excede 5 MiB");
      raw = data.subarray(0, used);
    } finally {
      fs.closeSync(fd);
    }
  } catch (error) {
    if (error instanceof InputError) throw error;
    // OS errors can include private file paths.
    throw new Error("Não foi possível ler o arquivo de entrada");
  }
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  } catch {
    throw new Error("Entrada precisa ser UTF-8 válido");
  }
  try {
    rejectAmbiguousJson(content);
    return JSON.parse(content);
  } catch (error) {
    if (error instanceof InputError) throw error;
    // Native parser errors may quote arbitrary input contents.
    throw new Error("JSON inválido no arquivo de entrada");
  }
}

interface Scenario {
  lots: Lot[];
  movements: { product: string; quantity: number; kind: MovementType; date?: string }[];
}

interface Options {
  asOf?: string;
  windowDays?: number;
  restockPath?: string;
  planPath?: string;
  productRiskOnly: boolean;
  expiryOnly: boolean;
  countsOnly: boolean;
  expiryStatus?: ExpiryStatus;
  expiryProduct?: string;
  restockOnly: boolean;
  onlyOrders: boolean;
  planOnly: boolean;
  shortagesOnly: boolean;
  failOnShortage: boolean;
}

function parseOptions(flags: string[]): Options {
  let asOf: string | undefined;
  let windowDays: number | undefined;
  let restockPath: string | undefined;
  let planPath: string | undefined;
  let productRiskOnly = false;
  let expiryOnly = false;
  let countsOnly = false;
  let expiryStatus: ExpiryStatus | undefined;
  let expiryProduct: string | undefined;
  let restockOnly = false;
  let onlyOrders = false;
  let planOnly = false;
  let shortagesOnly = false;
  let failOnShortage = false;
  for (const flag of flags) {
    if (flag.startsWith("--as-of=")) {
      if (asOf !== undefined) throw new Error("Opcao --as-of duplicada");
      asOf = flag.slice("--as-of=".length);
    } else if (flag.startsWith("--window=")) {
      if (windowDays !== undefined) throw new Error("Opcao --window duplicada");
      const raw = flag.slice("--window=".length);
      if (!/^\d+$/.test(raw)) throw new Error("Janela precisa ser um inteiro nao negativo");
      windowDays = Number(raw);
    } else if (flag.startsWith("--restock=")) {
      if (restockPath !== undefined) throw new Error("Opcao --restock duplicada");
      restockPath = flag.slice("--restock=".length);
      if (!restockPath.trim()) throw new Error("Arquivo de regras obrigatorio");
    } else if (flag.startsWith("--plan=")) {
      if (planPath !== undefined) throw new Error("Opcao --plan duplicada");
      planPath = flag.slice("--plan=".length);
      if (!planPath.trim()) throw new Error("Arquivo de demandas obrigatorio");
    } else if (flag === "--product-risk-only") {
      if (productRiskOnly) throw new Error("Opcao --product-risk-only duplicada");
      productRiskOnly = true;
    } else if (flag === "--expiry-only") {
      if (expiryOnly) throw new Error("Opção --expiry-only duplicada");
      expiryOnly = true;
    } else if (flag === "--counts-only") {
      if (countsOnly) throw new Error("Opção --counts-only duplicada");
      countsOnly = true;
    } else if (flag.startsWith("--expiry-product=")) {
      if (expiryProduct !== undefined) throw new Error("Opção --expiry-product duplicada");
      const product = flag.slice("--expiry-product=".length);
      if (!isValidName(product)) throw new Error("Produto inválido em --expiry-product");
      expiryProduct = product.trim();
    } else if (flag.startsWith("--expiry-status=")) {
      if (expiryStatus !== undefined) throw new Error("Opção --expiry-status duplicada");
      const status = flag.slice("--expiry-status=".length);
      if (status !== "expired" && status !== "due_soon" && status !== "fresh") {
        throw new Error("Use --expiry-status com expired, due_soon ou fresh");
      }
      expiryStatus = status;
    } else if (flag === "--restock-only") {
      if (restockOnly) throw new Error("Opção --restock-only duplicada");
      restockOnly = true;
    } else if (flag === "--only-orders") {
      if (onlyOrders) throw new Error("Opção --only-orders duplicada");
      onlyOrders = true;
    } else if (flag === "--fail-on-shortage") {
      if (failOnShortage) throw new Error("Opção --fail-on-shortage duplicada");
      failOnShortage = true;
    } else if (flag === "--shortages-only") {
      if (shortagesOnly) throw new Error("Opção --shortages-only duplicada");
      shortagesOnly = true;
    } else if (flag === "--plan-only") {
      if (planOnly) throw new Error("Opção --plan-only duplicada");
      planOnly = true;
    } else {
      throw new Error("Opcao desconhecida: consulte --help");
    }
  }
  if (windowDays !== undefined && asOf === undefined) {
    throw new Error("Informe --as-of junto com --window");
  }
  if (restockPath !== undefined && asOf === undefined) {
    throw new Error("Informe --as-of junto com --restock");
  }
  if (planPath !== undefined && asOf === undefined) {
    throw new Error("Informe --as-of junto com --plan");
  }
  if (failOnShortage && !planOnly) throw new Error("--fail-on-shortage exige --plan-only");
  if (shortagesOnly && !planOnly) throw new Error("--shortages-only exige --plan-only");
  if (planOnly) {
    if (asOf === undefined) throw new Error("Informe --as-of junto com --plan-only");
    if (planPath === undefined) throw new Error("Informe --plan junto com --plan-only");
    if (windowDays !== undefined || restockPath !== undefined || productRiskOnly || expiryOnly || restockOnly) {
      throw new Error("--plan-only é incompatível com --window, --restock, --product-risk-only, --expiry-only e --restock-only");
    }
  }
  if (onlyOrders && !restockOnly) throw new Error("--only-orders exige --restock-only");
  if (restockOnly) {
    if (asOf === undefined) throw new Error("Informe --as-of junto com --restock-only");
    if (restockPath === undefined) throw new Error("Informe --restock junto com --restock-only");
    if (windowDays !== undefined || productRiskOnly || expiryOnly || planPath !== undefined) {
      throw new Error("--restock-only é incompatível com --window, --product-risk-only, --expiry-only e --plan");
    }
  }
  if (productRiskOnly && asOf === undefined) {
    throw new Error("Informe --as-of junto com --product-risk-only");
  }
  if (productRiskOnly && (restockPath !== undefined || planPath !== undefined)) {
    throw new Error("Opcao --product-risk-only nao pode ser usada com --restock ou --plan");
  }
  if (countsOnly && !expiryOnly) throw new Error("--counts-only exige --expiry-only");
  if (expiryProduct !== undefined && !expiryOnly) {
    throw new Error("--expiry-product exige --expiry-only");
  }
  if (expiryStatus !== undefined && !expiryOnly) {
    throw new Error("--expiry-status exige --expiry-only");
  }
  if (expiryOnly && asOf === undefined) {
    throw new Error("Informe --as-of junto com --expiry-only");
  }
  if (expiryOnly && productRiskOnly) {
    throw new Error("--expiry-only e --product-risk-only são incompatíveis");
  }
  if (expiryOnly && (restockPath !== undefined || planPath !== undefined)) {
    throw new Error("--expiry-only é incompatível com --restock e --plan");
  }
  return { asOf, windowDays, restockPath, planPath, productRiskOnly, expiryOnly, countsOnly, expiryStatus, expiryProduct, restockOnly, onlyOrders, planOnly, shortagesOnly, failOnShortage };
}

const usage = [
  "Uso: node dist/cli.js CENARIO.json [OPÇÕES]",
  "     node dist/cli.js CENARIO.json --validate-only",
  "     node dist/cli.js --help",
  "Vencimentos: --as-of=AAAA-MM-DD --window=7 --expiry-only",
  "  Filtros: --expiry-status=expired|due_soon|fresh --expiry-product=NOME --counts-only",
  "Risco por produto: --product-risk-only (com --as-of)",
  "Reposição: --restock=REGRAS.json --restock-only --only-orders (com --as-of)",
  "Consumo: --plan=DEMANDAS.json --plan-only [--shortages-only] [--fail-on-shortage] (com --as-of)",
].join("\n");

function main(): void {
  if (process.argv.length === 3 && ["--help", "-h"].includes(process.argv[2])) {
    process.stdout.write(usage + "\n");
    return;
  }
  if (process.argv.length < 3) throw new Error(usage);
  const flags = process.argv.slice(3);
  const validateOnly = flags.includes("--validate-only");
  if (validateOnly && flags.length !== 1) {
    throw new Error("--validate-only deve ser usada sem outras opções");
  }
  const { asOf, windowDays, restockPath, planPath, productRiskOnly, expiryOnly, countsOnly, expiryStatus, expiryProduct, restockOnly, onlyOrders, planOnly, shortagesOnly, failOnShortage } = parseOptions(validateOnly ? [] : flags);
  const raw = readJson(process.argv[2]);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Cenario invalido");
  const scenario = raw as Scenario;
  if (!Array.isArray(scenario.lots) || !Array.isArray(scenario.movements)) {
    throw new Error("Esperados lotes e movimentos em listas");
  }
  if (scenario.movements.length > 5000) throw new Error("Limite de 5000 movimentos por cenário");
  let pantry = emptyPantry();
  for (const [index, lot] of scenario.lots.entries()) {
    try {
      pantry = registerLot(pantry, lot);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      throw new Error("Lote " + (index + 1) + ": " + error.message, { cause: error });
    }
  }
  for (const [index, item] of scenario.movements.entries()) {
    const label = "Movimento " + (index + 1) + ": ";
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(label + "esperado um objeto");
    }
    try {
      pantry = moveStock(pantry, item.product, item.quantity, item.kind, item.date);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      throw new Error(label + error.message, { cause: error });
    }
  }
  let output: unknown;
  if (validateOnly) {
    output = { valid: true };
  } else if (asOf === undefined) {
    output = report(pantry);
  } else if (restockOnly && restockPath !== undefined) {
    const restock = restockReport(pantry, readJson(restockPath) as RestockRule[], asOf);
    output = onlyOrders ? {
      ...restock, suggestions: restock.suggestions.filter(item => item.orderUnits > 0),
    } : restock;
  } else if (planOnly && planPath !== undefined) {
    const plan = planConsumption(pantry, readJson(planPath) as PlannedDemand[], asOf);
    if (failOnShortage && plan.totalMissing > 0) process.exitCode = 1;
    output = shortagesOnly ? {
      asOf: plan.asOf,
      totalMissing: plan.totalMissing,
      demands: plan.demands.filter(demand => demand.missing > 0)
        .map(({ product, date, missing }) => ({ product, date, missing })),
    } : plan;
  } else {
    const expiryPantry = expiryProduct === undefined ? pantry : {
      ...pantry, lots: pantry.lots.filter(lot => lot.product === expiryProduct),
    };
    const expiry = expiryReport(expiryPantry, asOf, windowDays ?? 7);
    if (expiryOnly) {
      const filtered = expiryStatus === undefined ? expiry : {
        ...expiry,
        entries: expiry.entries.filter(lot => lot.status === expiryStatus),
        lotsByStatus: { expired: 0, due_soon: 0, fresh: 0, [expiryStatus]: expiry.lotsByStatus[expiryStatus] },
        unitsByStatus: { expired: 0, due_soon: 0, fresh: 0, [expiryStatus]: expiry.unitsByStatus[expiryStatus] },
      };
      const { entries: _entries, ...totals } = filtered;
      output = countsOnly ? totals : filtered;
    } else {
      const productRisk = summarizeProductExpiryRisk(expiry);
      output = productRiskOnly ? productRisk : {
        ...report(pantry),
        expiry,
        productRisk,
        ...(restockPath === undefined ? {} : {
          restock: restockReport(pantry, readJson(restockPath) as RestockRule[], asOf),
        }),
        ...(planPath === undefined ? {} : {
          consumptionPlan: planConsumption(pantry, readJson(planPath) as PlannedDemand[], asOf),
        }),
      };
    }
  }
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
}

try {
  main();
} catch (error) {
  process.stderr.write("Erro: " + (error instanceof Error ? error.message : String(error)) + "\n");
  process.exitCode = 2;
}
