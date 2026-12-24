# Despensa e Validades: guia técnico

## Escopo real

CLI TypeScript de lotes de alimento com consumo FEFO e geração de relatórios de estoque.

## Arquivos relacionados

`src/expiry.ts`, `src/pantry.ts`, `src/meal-plan.ts`, `src/restock.ts`, `src/cli.ts` e exemplos.

## Procedimento de validação

`npm install`, `npm test` e `node dist/cli.js examples/scenario.json`.

Se algo não puder ser executado, registrar como pendente, sem afirmar sucesso. Preservar resultados reais de CI vinculados aos commits relevantes.

## Casos para revisão

Testar duas validades iguais, consumo maior que saldo, lote já vencido, quantidade inválida e imutabilidade dos resultados.

## Privacidade dos diagnósticos

Os testes de regressão rejeitam arquivos ausentes e JSON malformado no
cenário, nas regras e nas demandas sem incluir caminhos privados ou trechos
da entrada em stderr. Também verificam erros de registros duplicados e
quantidade insuficiente sem expor nomes ou identificadores. O processo
retorna código 2, stdout vazio e mantém os arquivos inalterados.

## Próxima evolução

Antes de alertas automáticos, documentar política de data local/fuso e como registrar descarte sem duplicação.

Para avaliar uma distribuição comercial, ainda é necessário definir o
pacote de distribuição e sua versão, garantir instalação reproduzível,
validar recuperação e integridade do estado persistente caso este seja
introduzido, e revisar a experiência de uso (inclusive acessibilidade de
uma eventual interface). A CLI atual somente reconstrói cenários locais
em memória: não mantém cadastro persistente nem oferece sincronização.
O formato JSON deve ser analisado quanto à rejeição de chaves duplicadas
e o tempo/memória de cenários nos limites documentados deve ser medido.
Não há garantia de adequação a requisitos comerciais ou segurança alimentar.

## Para submeter uma mudança

- [ ] Especificar problema e comportamento esperado.
- [ ] Anexar evidência de teste ou reprodução real.
- [ ] Revisar acessibilidade, privacidade e licenças quando aplicável.
- [ ] Submeter em branch separada e revisar antes de merge.
