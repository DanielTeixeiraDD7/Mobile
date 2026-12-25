# Design — Mesa a Dois

## Identidade e acessibilidade
- Interface em português de Portugal e euros, com datas da Europa/Lisboa. Evitar linguagem culpabilizadora; usar ações claras, mensagens curtas e feedback visível.
- Preservar a identidade visual existente em `src/style.css`, a hierarquia tipográfica e os cartões. Preferir melhorias coerentes à substituição de todo o design.
- Navegação consistente: Semana, Compras, Preparar, Saídas e Gostos; ação principal visível, ações destrutivas claras. Mostrar estados de vazio, carregamento, erro, offline e sucesso.
- O significado de preço estimado, pago, promoção condicionada e preço em falta não depende apenas da cor.
- Usar elementos semânticos, labels de formulários e nomes de acesso dos botões; garantir foco visível, navegação por teclado, contraste e alvos de toque adequados.

## Verificação visual
Testar primeiro em 390 × 844 e 360 × 800 (aproximações de telemóveis), depois 1280 × 800. Confirmar que não há scroll horizontal involuntário, textos cortados, campos inacessíveis ou modais fora do ecrã. Testar com conteúdo comprido, erros e lista vazia. O teste em Chromium não substitui Safari/iOS ou Samsung reais.
