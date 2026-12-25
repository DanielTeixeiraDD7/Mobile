# Verificação antes de concluir uma alteração

Execute a partir da pasta `mesa-a-dois-app`, com Node 24, npm, Python 3 e Git.

```sh
npm ci
npm test
npm run verify
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
npm run verify:browser
```

`verify` testa regras de preços/orçamento e gera um build isolado com configuração fictícia. `verify:browser` gera novamente esse build e executa fluxos no Chromium com duas contas e uma API totalmente simuladas. Se for necessário usar um binário Chromium instalado, definir `MESA_TEST_CHROMIUM=/caminho/para/chromium`. Não usar perfis pessoais; o teste cria contextos descartáveis. Não é feita nenhuma chamada a Auth/RPC da Mesa real. A instalação de dependências pode exigir rede.

Checklist de revisão:
- Rever arquivos alterados, apenas nesta aplicação; não incluir segredos, `.env.production`, resultados, dados reais ou diretórios de outras aplicações.
- Testar interface e regras relevantes com dados sintéticos, em pelo menos dois tamanhos móveis. Guardar comandos, casos cobertos e o que ficou por testar.
- Verificar manualmente teclado, contraste e Safari/iOS/Android quando disponível. Verificar autenticação/RLS/migrations reais **apenas num ambiente de teste separado**, com conta alheia e anónima incluídas; o mock não substitui esse teste.
- Verificar a publicação atual em modo só leitura: HTML, bundle JS/CSS e catálogo devem carregar; a página de entrada deve estar acessível. Não iniciar sessão na produção para fazer testes.
- Separar a verificação de publicação. Nunca publicar build fictício; não copiar automaticamente `dist` para `../mesa-a-dois`. Confirmar versão e diff com o proprietário antes de atualizar Pages.
- O levantamento semanal mantém `public/weekly-prices.json` e `../mesa-a-dois/weekly-prices.json` iguais. Rebase/atualize a branch antes de publicar para não perder um levantamento. Não sobrescrever preços indicados pelo utilizador, nem alterar outros projetos.
