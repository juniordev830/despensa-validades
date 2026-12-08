# Campos do lote no estoque e nos relatórios

Um arquivo de origem pode trazer colunas adicionais que não fazem parte do estoque. O cadastro deve conservar só os campos que o projeto conhece, sem transportar esses dados para as consultas.

## Critérios de aceitação

- O cadastro guarda apenas `id`, `product`, `expiresOn` e `quantity` após a mesma validação e normalização atuais.
- Campos adicionais não impedem a leitura do arquivo e não aparecem no relatório padrão nem na lista de vencimentos. A entrada não é regravada.
- A prioridade FEFO, as quantidades e a agregação por produto não mudam.
