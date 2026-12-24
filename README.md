# Despensa e Validades

**Navegação** · [Funcionalidades implementadas](#funcionalidades-implementadas) · [Executar](#executar) · [Testes](#testes) · [Código e estudo](docs/ENGENHARIA_REVERSA.md)

Ferramenta local em **TypeScript** para analisar lotes de alimentos e apoiar a redução de desperdício, priorizando os itens com vencimento mais próximo (FEFO). A versão 0.1.1 é candidata a distribuição como CLI somente leitura para Node.js 22+ em Linux e Windows. O cenário JSON é fornecido pelo operador; não há cadastro persistente, interface gráfica, autenticação, sincronização nem decisão de segurança alimentar.

## Funcionalidades implementadas

- Cadastro validado de lotes com produto, quantidade inteira e validade ISO.
- Ordenação por data de vencimento e ID para desempate. Quando dois IDs
  distintos têm a mesma ordem para a comparação linguística (como acentos
  em formas Unicode diferentes), prevalece a ordem dos valores exatos,
  independentemente da ordem de cadastro.
- Consumo e descarte de estoque por produto, sem permitir saldo negativo.
- Retirada automática dos lotes que vencem primeiro; movimentações mantêm os IDs e quantidades atendidos.
- Estado imutável e relatório em JSON para inspeção e futura interface.

<!-- mapa-arquitetura: referencia-2026-12-17 -->
## Arquitetura e fluxo dos dados

```mermaid
flowchart TD
    subgraph MAPA["Fluxo do projeto"]
        subgraph local["Entradas locais"]
            sample["Cenário de exemplo<br/>examples/scenario.json"]
            aux["Regras ou demandas<br/>JSON auxiliar informado"]
        end
        subgraph ui["Terminal e estoque"]
            cli["CLI local / despensa-validades<br/>JSON limitado, sem chaves repetidas<br/>saída JSON<br/>src/cli.ts"]
            stock["Movimentos e estoque FEFO<br/>src/pantry.ts"]
        end
        subgraph projections["Relatórios e simulação"]
            expiry["Alertas por validade<br/>src/expiry.ts"]
            risk["Risco por produto<br/>src/product-risk.ts"]
            restock["Sugestões de reposição<br/>src/restock.ts"]
            plan["Prévia de consumo<br/>src/meal-plan.ts"]
        end
        sample -->|lotes e movimentos| cli
        aux -.->|nos modos adicionais| cli
        cli -->|reconstrói em memória| stock
        stock -->|ordena lotes| expiry
        expiry -->|entrega classificação| risk
        expiry -->|informa vencimentos| restock
        stock -->|fornece lotes| plan

    end
    classDef terminal fill:#DCEBFA,stroke:#54779D,color:#172B41,rx:8px,ry:8px
    classDef reports fill:#DDF0E5,stroke:#51846D,color:#183A2B,rx:8px,ry:8px
    classDef files fill:#FBE8D7,stroke:#A37549,color:#462E1B,rx:8px,ry:8px
    class cli,stock terminal
    class expiry,risk,restock,plan reports
    class sample,aux files
    style ui fill:#F1F6FD,stroke:#54779D,color:#172B41,rx:12px,ry:12px
    style projections fill:#EFF8F2,stroke:#51846D,color:#183A2B,rx:12px,ry:12px
    style local fill:#FFF6ED,stroke:#A37549,color:#462E1B,rx:12px,ry:12px
    style MAPA fill:#e4e8fb,stroke:#9b8cba,color:#232642
```

A [CLI](src/cli.ts) reconstrói o estoque do cenário em cada execução. As regras
de [lotes e movimentos](src/pantry.ts) priorizam o vencimento mais próximo.
Os módulos de [vencimento](src/expiry.ts), [risco por produto](src/product-risk.ts),
[reposição](src/restock.ts) e [simulação de consumo](src/meal-plan.ts) usam esse
estado para gerar o resultado do modo selecionado, sem gravar no arquivo de
origem. Os modos de reposição e simulação recebem um JSON auxiliar.

## Executar

Instale Node.js 22+ e execute os comandos a partir da raiz:

```bash
npm ci --ignore-scripts
npm test
node dist/cli.js examples/scenario.json
```

O arquivo `examples/scenario.json` cadastra dois lotes de arroz e um de feijão; depois consome quatro unidades de arroz e descarta uma de feijão. O relatório mostra que o lote mais próximo do vencimento é consumido primeiro.

Cada lote usa só `id`, `product`, `expiresOn` e `quantity`. Campos extras no
arquivo não são copiados para o estoque ou para os relatórios; o JSON de entrada
permanece intacto. Se um lote for inválido, a CLI indica sua posição na lista
(`Lote 2:`, por exemplo), sem emitir relatório parcial. Veja a
[especificação do lote](docs/specs/002-campos-de-lote.md).

Para conferir um cenário sem imprimir estoque nem histórico, use:

```bash
node dist/cli.js examples/scenario.json --validate-only
```

A CLI verifica os lotes e simula os movimentos em memória. Se tudo estiver
válido, imprime apenas `{"valid": true}` (formatado como JSON) e sai com código
0. Caso contrário, informa o erro em stderr, não gera JSON e sai com código 2.
Use essa opção sozinha; ela não valida arquivos de reposição ou demanda, nem
modifica o cenário.

Para listar as opções sem abrir um cenário, execute `node dist/cli.js --help`
(depois de compilar). A ajuda lista os modos de vencimento, reposição,
consumo e validação.

## Pacote local instalável (0.1.1)

O código está licenciado em [MIT](LICENSE). O pacote inclui a licença
original, documentação, fontes TypeScript, exemplos fictícios e JavaScript
compilado. Não contém bases reais, testes, dependências instaladas ou
credenciais. TypeScript 5.9.3 (Apache-2.0) é uma dependência de desenvolvimento,
registrada com integridade no lockfile; não é instalado para executar a CLI.

Crie um candidato a distribuição **sem publicar no npm**:

```bash
npm ci --ignore-scripts
npm test
mkdir release-0.1.1 && npm pack --ignore-scripts --pack-destination release-0.1.1
```

A pasta de saída precisa ser nova. Se ela já existir, escolha outro nome
para evitar sobrescrever o pacote anterior. A partir de uma pasta separada,
com Node.js 22+ e npm:

```bash
npm install --offline --ignore-scripts --omit=dev --no-audit --no-fund /caminho/release-0.1.1/despensa-validades-0.1.1.tgz
npx --no-install despensa-validades --help
npx --no-install despensa-validades node_modules/despensa-validades/examples/scenario.json --validate-only
```

Use um cenário de sua escolha; o programa apenas lê os arquivos e escreve
o resultado no terminal. Guarde versões e cópias dos próprios JSONs em
local privado. Para retornar a uma versão anterior, reinstale o arquivo
.tgz correspondente; a CLI não migra nem grava dados. O teste de pacote
compara dois arquivos tarball gerados do mesmo build e testa instalação
offline em diretório limpo e execução sem TypeScript. Isso não certifica
arquivos produzidos por versões distintas de Node/npm ou sistemas distintos.
Não há publicação comercial ou certificação de segurança alimentar.

## Testes

`npm test` compila o TypeScript e roda testes automatizados cobrindo ordem FEFO, empate, imutabilidade, histórico, datas inválidas, duplicidade, consumo e descarte.

## Limitações

Este primeiro incremento é **biblioteca de domínio com CLI de demonstração**. Ainda não há frontend React, IndexedDB, registro persistente de dados reais nem autenticação. Não utilizar informações pessoais nos exemplos. Quantidades representam unidades inteiras; pesagem fracionada requer nova modelagem e testes.


## Alertas de vencimento

O relatório opcional classifica os lotes ainda disponíveis como \`expired\` (validade anterior à data), \`due_soon\` (vence hoje ou dentro da janela) e \`fresh\` (fora da janela), com totais de lotes e unidades por categoria.

```bash
node dist/cli.js examples/scenario.json --as-of=2026-11-08
node dist/cli.js examples/scenario.json --as-of=2026-11-08 --window=14
```

As datas são comparadas como dias civis em UTC, sem depender do fuso horário da máquina. A janela é um inteiro de 0 a 3650 dias. Os relatórios não substituem a inspeção física dos alimentos nem determinam se um produto está próprio para consumo.

Para exportar somente as validades por lote e seus totais, sem incluir o
histórico de movimentações, use:

```bash
node dist/cli.js examples/scenario.json --as-of=2026-11-08 --window=14 --expiry-only
```

Para consultar a validade de apenas um produto, combine `--expiry-only`
com `--expiry-product=Arroz`. Use o nome exato cadastrado (incluindo letras
maiúsculas e acentos); espaços nas pontas são ignorados. O filtro compõe com
`--expiry-status` e `--counts-only`, e os totais refletem apenas os lotes
selecionados. Se o produto não existir, a consulta retorna totais zerados.

Com `--expiry-only`, use `--expiry-status=expired` para exportar só vencidos,
`due_soon` para a janela indicada ou `fresh` para depois da janela. O JSON mantém
o formato do relatório; as contagens das situações não selecionadas ficam em
zero. Os lotes não selecionados não aparecem.

A saída é o mesmo objeto `expiry` do relatório completo. A opção exige
`--as-of` e não pode ser combinada com `--product-risk-only`, `--restock`
ou `--plan`. Ela não altera o arquivo de entrada.

Para compartilhar apenas totais de lotes e unidades, sem nomes de produtos
nem identificadores de lotes, use `--counts-only` com `--expiry-only`.
A data de referência e a janela continuam no JSON, e `--expiry-status`
pode restringir a contagem a uma situação:

```bash
node dist/cli.js examples/scenario.json --as-of=2026-11-08 --window=14 \
  --expiry-only --expiry-status=fresh --counts-only
```

## Planejamento de reposicao por estoque util

O comando pode sugerir quanto comprar por produto a partir de um estoque minimo e de um objetivo definido manualmente. Lotes vencidos ou zerados **nao contam** como estoque disponivel; produtos que vencem exatamente na data da consulta ainda contam.

```bash
npm test
node dist/cli.js examples/scenario.json --as-of=2026-11-08 --restock=examples/restock-rules.json
```

O arquivo de regras e uma lista JSON com `product`, `minimumUnits` e `targetUnits`. Se o estoque utilizavel ficar abaixo do minimo, o relatorio `restock` calcula a quantidade necessaria para chegar ao alvo, sem modificar lotes. Nao ha compras automatizadas, consulta a precos ou garantia de qualidade dos alimentos. Os testes automatizados cobrem expiracao, limiares, dados invalidos e imutabilidade.


Para exportar só o relatório de reposição, sem os lotes e as movimentações:

```bash
node dist/cli.js examples/scenario.json --as-of=2026-11-08 \
  --restock=examples/restock-rules.json --restock-only
```

A saída é o próprio objeto `restock` do relatório completo. A opção exige
`--as-of` e `--restock` e não pode ser combinada com `--window`, `--expiry-only`,
`--product-risk-only` ou `--plan`. Os arquivos de entrada permanecem intactos.

Para usar o relatório como lista de compras, combine `--restock-only` com
`--only-orders`. Só aparecem produtos com quantidade de compra
(`orderUnits`) maior que zero. O total e os campos do JSON não mudam,
e nenhuma compra é feita pelo programa.


## Simulacao de consumo por data (FEFO)

O planejador `planConsumption(pantry, demands, asOf)` projeta o uso futuro de
estoque, priorizando os lotes que vencem primeiro (*first expiring, first out*).
Lotes vencidos antes da data da demanda nao sao utilizados; lotes que vencem
na propria data ainda podem ser consumidos. Demandas fora de ordem sao
organizadas cronologicamente, preservando a ordem de entrada no mesmo dia.

```bash
npm test
node dist/cli.js examples/scenario.json --as-of=2026-11-08 \
  --plan=examples/consumption-demands.json
```

O JSON de demandas contem objetos `{"product":"Arroz","date":"2026-11-09","units":3}`.
O relatorio `consumptionPlan` informa alocacoes por lote, demanda atendida,
faltas e saldos simulados. O estoque original permanece intacto. O limite
e de 1.000 demandas por execucao e 1.000.000 de unidades por demanda.
Ao usar a função diretamente, monte os lotes com `registerLot`: o simulador
rejeita lotes com produto ou identificador vazio, inválido ou com espaços
nas extremidades, evitando falsas faltas por divergência no nome do produto.

Para exportar só a simulação, sem o histórico de movimentações ou os
relatórios de vencimento, use:

```bash
node dist/cli.js examples/scenario.json --as-of=2026-11-08 \
  --plan=examples/consumption-demands.json --plan-only
```

A saída é o mesmo objeto `consumptionPlan` do relatório completo, com os IDs
de lote usados nas alocações. A opção exige `--as-of` e `--plan` e não pode ser
combinada com `--window`, `--restock` ou outro modo de exportação exclusiva.
Nenhum arquivo de entrada é alterado.

Acrescente `--shortages-only` ao `--plan-only` para obter apenas
`asOf`, `totalMissing` e as demandas com falta, cada uma com produto, data e
unidades faltantes. A lista segue a ordem da simulação e não contém
identificadores de lote, alocações nem saldos. Sem faltas, a lista é vazia
e o total é zero.

Para usar a simulação em automações, acrescente `--fail-on-shortage`.
O JSON sai normalmente, mas o processo retorna 1 se houver falta, 0 se
a demanda for atendida e 2 se a entrada for inválida. Exige `--plan-only`
e pode ser combinado com `--shortages-only`. Nenhum estoque é alterado.


**Importante:** trata-se de uma projecao local, sem reserva real de estoque,
sem compras automaticas e sem previsao de demanda. A simulacao considera
quantidades e datas explicitamente informadas; nao substitui controles de
seguranca alimentar nem validacao operacional.

## Risco de vencimento por produto

A função pura `productExpiryRiskReport(pantry, asOf, windowDays)`, em `src/product-risk.ts`, agrupa quantidades de lotes **vencidos, vencendo na janela e ainda frescos** por nome de produto. O relatório ordena os produtos pelo volume vencido ou próximo do vencimento, apresenta `totalAtRiskUnits` e não modifica o estoque. O prazo padrão é de sete dias, com limite de 3650. Este é um sinal de priorização de estoque: não determina se alimentos podem ser consumidos.

O relatório também está disponível na CLI quando `--as-of` é informado, no campo JSON `productRisk`. A opção `--window` define a mesma janela para os relatórios de vencimento e risco por produto.

Para exportar apenas a agregação, sem IDs de lote, movimentações ou
alocações, use `--product-risk-only`. A saída JSON passa a ser o próprio
objeto `productRisk` e ainda contém os nomes dos produtos. O cenário é
validado e não é alterado. A opção exige `--as-of`, aceita `--window`
e não pode ser combinada com `--restock` ou `--plan`.

```bash
node dist/cli.js examples/scenario.json --as-of=2026-11-08 --product-risk-only
```


Todos os arquivos JSON da CLI (cenário, regras e demandas) devem ser arquivos regulares UTF-8 de até 5 MiB, com profundidade máxima de 64 contêineres (objetos ou listas) e sem chaves repetidas no mesmo objeto, inclusive nomes equivalentes por escapes Unicode. Entradas inválidas ou acima do limite terminam com código 2 e sem relatório parcial.
Erros de leitura, UTF-8, profundidade, duplicidade de chaves e sintaxe JSON não mostram caminhos nem trechos do
arquivo. Lotes duplicados, estoque insuficiente e regras duplicadas são
identificados pelo tipo e, quando aplicável, pela posição, sem imprimir o
ID ou nome do produto. Relatórios completos continuam mostrando os dados
solicitados; use as opções agregadas para compartilhar somente os totais.

## Documentação de desenvolvimento

O [guia de validação e evolução](docs/GUIA_DE_VALIDACAO.md) registra o estado atual, os testes e os próximos incrementos deste projeto.
Os nomes de produtos e identificadores de lote rejeitam quebras de linha,
tabulações e outros caracteres de controle. A mesma regra vale para o produto
em demandas da simulação e nas regras de reposição. Espaços comuns nas
extremidades continuam sendo removidos. Um lote ausente também recebe erro
de validação explícito.

O cadastro de lotes possui limite de 5.000 registros em uma mesma despensa; a CLI aceita no máximo 5.000 movimentos por cenário para evitar expansão ilimitada do estado em memória. O programa recusa estados de despensa sem listas de lotes e movimentos.

## Código e roteiro de estudo

Como testar a escolha de um lote quando quantidade e vencimento das alternativas são distintos? O [guia de engenharia reversa](docs/ENGENHARIA_REVERSA.md) reúne o mapa dos módulos e uma pergunta técnica baseada no projeto.

Mantido por [João Junior](https://github.com/juniordev830).


### Data do movimento

Adicione `"date": "2026-11-08"` a um movimento no cenário quando
quiser aplicar a validade naquela data. Um `consumed` não usa lotes com
validade anterior a esse dia. Um `discarded` pode removê-los. Em ambos,
a data é registrada no histórico; sem esse campo vale a regra original.
Isso controla o saldo, não avalia se o alimento está próprio para consumo.
Veja a [especificação](docs/specs/001-data-de-movimento.md).
