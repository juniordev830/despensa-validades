# Localização de movimentos inválidos no cenário

A CLI deve indicar a posição (contada a partir de 1) em `movements`
quando um registro inválido impedir a reconstrução do estoque. Preserve
a razão de negócio existente para estoque insuficiente e trate um campo
sem registro como objeto ausente, não como erro interno do JavaScript.

Continue encerrando com status 2, sem relatório parcial e sem alterar o
arquivo. Corrigida a linha indicada, o mesmo cenário volta a gerar relatório.
