# Mesa a Dois
Planeador de refeições partilhado, feito com Vue 3, TypeScript e Vite. Publicado em GitHub Pages na pasta `mesa-a-dois`. Os dados são guardados num projeto Supabase separado, com dois acessos privados por código. Não está ligado ao Budget.

Usa `npm ci` seguido de `npm run build`. O ficheiro de ambiente precisa de `VITE_MESA_URL` (URL pública do projeto) e `VITE_MESA_KEY` (chave **publicável**, nunca uma chave de serviço). O segredo de cada membro não faz parte deste repositório.

## Connexion avec Budget

Mesa utilise la connexion e-mail/mot de passe du Budget avec une session locale
distincte. Aucun compte n'est créé ou modifié dans Budget. L'Edge Function
`mesa-budget` valide le jeton auprès du projet Auth de Budget. Le RPC réservé
au service côté Mesa ne donne accès qu'aux deux comptes déjà associés aux profils.
Les associations sont provisionnées en base, jamais dans le dépôt. Aucun repas
ni budget repas n'est lu dans la base de Budget.
