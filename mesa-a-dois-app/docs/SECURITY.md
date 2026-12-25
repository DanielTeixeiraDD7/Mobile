# Segurança — Mesa a Dois

## Limites de confiança
O frontend vive em GitHub Pages público: todo o código e qualquer ficheiro publicado são legíveis. Só incluir a URL e a chave **publicável** específica da Mesa; nunca publicar chaves de serviço, JWTs de sessão, convites, chaves de recuperação, emails, dados de contas ou dados domésticos. Não usar credenciais de Budget.

O código atual usa Supabase Auth por conta, e a Edge Function `mesa-account` valida a identidade junto de Auth antes de chamar funções de dados restritas ao papel de serviço. A associação de conta a lugar na mesa é determinada no servidor, não num campo fornecido pelo cliente. As tabelas são privadas e os votos/gostos devem respeitar esse lugar. CORS não é autorização. Verificar os grants/RLS e as funções efetivamente instaladas em ambiente de teste antes de alterar o backend; os ficheiros SQL históricos no repositório não provam a configuração atualmente instalada.

## Riscos e ações
- Acesso horizontal: testar conta A, B, ausência de sessão e conta alheia. A e B partilham a sua mesa; nenhum pedido pode atuar como outro lugar escolhendo um identificador.
- Convites e recuperação: manter provas fora do repositório e dos logs; digest de recuperação, convite de uso único, rotação de recuperação e bloqueio concorrente. Testar expiração, reutilização e falhas em ambiente descartável. Tratar recuperação comprometida como segredo roubado e revogar sessões quando necessário.
- Preços e dados externos: validar esquema, HTTPS/dominios permitidos, datas, quantidade, valores em cêntimos. Não executar texto ou scripts de um catálogo. Escapar conteúdo e não transferir informações privadas para lojas.
- Operações: nenhuma chave de serviço no navegador, nenhuma API privilegiada para roles anónimos/autenticados, nenhum acesso entre aplicações. Alterações à autenticação, permissões, migrations ou dependências requerem revisão específica. Nunca reduzir RLS para resolver um erro.
- Testes: usar apenas dados sintéticos e backend simulado para os testes frontend locais; abortar tráfego de rede fora das rotas permitidas. Não criar contas reais, não ler dados existentes, não efetuar testes de escrita na produção. Uma simulação confirma UX e contratos, não a segurança real do backend.
- Publicação: revisão de diff restrito à Mesa; não incluir ficheiros de ambiente, relatórios com dados privados nem fixtures contendo credenciais reais. Fazer sempre backup/planeamento explícito antes de qualquer migração autorizada.

Referências: [segurança da Data API](https://supabase.com/docs/guides/api/securing-your-api), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
