# Despensa e Validades: guia técnico

## Escopo real

CLI TypeScript de lotes de alimento com consumo FEFO e geração de relatórios de estoque.

## Arquivos relacionados

`src/expiry.ts`, `src/pantry.ts`, `src/meal-plan.ts`, `src/restock.ts`, `src/cli.ts` e exemplos.

## Procedimento de validação

`npm ci --ignore-scripts`, `npm test` e `node dist/cli.js examples/scenario.json`.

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

## Critérios de distribuição local (0.1.1)

O escopo avaliado é a CLI somente leitura, em Linux/Windows com Node.js 22+.
O pacote npm local mantém a licença MIT, não instala dependências de execução,
e é testado em instalação limpa offline sem TypeScript. O teste verifica
dois tarballs do mesmo build idênticos e o comando instalado. A CI também
compila e executa a suíte completa em Linux e Windows.

Todos os JSONs têm limite de 5 MiB, 64 contêineres aninhados e chaves únicas
por objeto. O cenário aceita até 5.000 lotes e movimentos; reposição e
simulação aceitam até 1.000 regras/demandas. Os diagnósticos não citam
os caminhos nem as chaves privadas. Planejamento, estoque e relatórios
são calculados em memória e não gravam os arquivos fornecidos. Em caso de
falha, corrija o JSON original em uma cópia e execute novamente; para
reverter uma versão instale o tarball anterior.

Em uma execução local Linux com Node 24.24.0, um cenário fictício de 725.025 bytes, 5.000 lotes e 5.000 movimentos do mesmo produto concluiu a validação em aproximadamente 2,75 s, RSS máxima do subprocesso de 180.668 KiB e SHA-256 de entrada preservado. Outro cenário fictício com 5.000 lotes em ordem inversa, 5.000 movimentos do mesmo produto, 1.000 regras e 1.000 demandas executou o relatório completo em aproximadamente 2,77 s, RSS máxima de 199.144 KiB, 840.920 bytes de entrada e 3.620.805 caracteres de saída; 1.000 sugestões, 1.000 demandas, nenhuma unidade faltante e todos os SHA-256 preservados. São medidas deste ambiente e desses cenários, não garantias universais de latência. Para execução consistente, forneça cópias locais estáveis dos arquivos sem editores concorrentes.

Não há distribuição comercial publicada, cadastro persistente, previsão
de demanda, UI, sincronização ou integração externa. A entrada e os
resultados devem ser protegidos pelo operador. Não é um controle de
segurança alimentar, nem uma certificação de adequação regulatória.

## Para submeter uma mudança

- [ ] Especificar problema e comportamento esperado.
- [ ] Anexar evidência de teste ou reprodução real.
- [ ] Revisar acessibilidade, privacidade e licenças quando aplicável.
- [ ] Submeter em branch separada e revisar antes de merge.
