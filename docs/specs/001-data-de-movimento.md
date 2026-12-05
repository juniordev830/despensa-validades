# 001: validação temporal de movimentos FEFO

Um consumo registrado com data não deve ser abatido de um lote que já
estava vencido naquele dia. Um descarte, por outro lado, pode incluir lotes
vencidos. É controle de estoque, não uma avaliação do alimento.

## Aceitação

- Um movimento pode informar `date` em AAAA-MM-DD. O consumo exclui
  lotes cuja validade seja anterior à data; a igualdade continua elegível
  para o cálculo de estoque, sem atestar aptidão para consumo.
- Se o saldo dentro dessa regra não cobrir o consumo, recusar sem alterar
  o estado nem retornar relatório parcial do cenário.
- Descartes usam a ordem existente, inclusive de lotes vencidos. Datas
  inválidas são rejeitadas para qualquer tipo de movimento.
- Cenários sem data mantêm exatamente o formato e a semântica anteriores.
  Movimentos datados preservam a data no histórico JSON.
