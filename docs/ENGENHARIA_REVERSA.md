# Engenharia reversa e estudo — Despensa e Validades

## Objetivo e fluxo

Controle de lotes com prioridade por vencimento. src/pantry.ts administra lotes e movimentos, meal-plan.ts usa a disponibilidade no planejamento, e expiry.ts e product-risk.ts apresentam visões de vencimento.

**Tecnologias identificadas** · TypeScript, Node.js.

**Revisão de referência** · `4f61118dc647`.

## Mapa do código

| Caminho | Papel de leitura | Símbolos selecionados |
| --- | --- | --- |
| [src/cli.ts](../src/cli.ts) | Ponto de leitura para entrada ou composição | `readJson`, `Scenario`, `parseOptions` |
| [src/expiry.ts](../src/expiry.ts) | Implementação | `ExpiryEntry`, `ExpiryReport`, `midnightUTC`, `expiryReport` |
| [src/meal-plan.ts](../src/meal-plan.ts) | Implementação | `PlannedDemand`, `PlannedAllocation`, `DemandFulfillment`, `ConsumptionPlan`, `dayNumber`, `safeAdd`, `planConsumption` |
| [src/pantry.ts](../src/pantry.ts) | Implementação | `Lot`, `Movement`, `Pantry`, `validDate`, `requireQuantity`, `validName`, `registerLot`, `byExpiry`, `moveStock` |
| [src/product-risk.ts](../src/product-risk.ts) | Implementação | `ProductExpiryRisk`, `ProductExpiryRiskReport`, `productExpiryRiskReport` |
| [src/restock.ts](../src/restock.ts) | Implementação | `RestockRule`, `RestockSuggestion`, `RestockReport`, `restockReport` |

## Configuração e referências

Ambiente e dependências: [package.json](../package.json).

Referências existentes: [docs/GUIA_DE_VALIDACAO.md](GUIA_DE_VALIDACAO.md).

## Roteiro de estudo e desenvolvimento

1. Comece pelo fluxo descrito acima e localize seus pontos de entrada no mapa. Acompanhe uma entrada válida até a transformação ou a resposta.
2. Abra um teste relacionado ao fluxo e descreva qual regra ele protege. Compare o tratamento esperado para entradas válidas, inválidas e nos limites.
3. Ao adicionar uma regra, determine qual módulo controla o dado e cubra o caso nesse nível. Em seguida, confira o efeito no comando, na API ou na interface de entrada.

**Pergunta de entrevista**

Como testar a escolha de um lote quando quantidade e vencimento das alternativas são distintos?

## Testes versionados

Arquivos para começar a leitura dos cenários de teste: [tests/expiry.test.cjs](../tests/expiry.test.cjs), [tests/meal-plan.test.cjs](../tests/meal-plan.test.cjs), [tests/pantry.test.cjs](../tests/pantry.test.cjs), [tests/product-risk.test.cjs](../tests/product-risk.test.cjs), [tests/restock.test.cjs](../tests/restock.test.cjs).

Os comandos e versões de runtime usados no CI ficam em [.github/workflows/ci.yml](../.github/workflows/ci.yml).

[Voltar ao README](../README.md).
