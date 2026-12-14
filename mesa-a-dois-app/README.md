# Mesa a Dois
Planeador de refeições partilhado, feito com Vue 3, TypeScript e Vite. Publicado em GitHub Pages na pasta `mesa-a-dois`. Os dados são guardados num projeto Supabase separado, com dois acessos privados por código. Não está ligado ao Budget.

Usa `npm ci` seguido de `npm run build`. O ficheiro de ambiente precisa de `VITE_MESA_URL` (URL pública do projeto) e `VITE_MESA_KEY` (chave **publicável**, nunca uma chave de serviço). O segredo de cada membro não faz parte deste repositório.

## Comptes Mesa a Dois

Mesa a sa propre connexion. Les invitations sont individuelles et à usage unique.
Chaque personne choisit son mot de passe, et garde sa clé de récupération hors de l'app.
La clé de récupération est renouvelée à chaque réinitialisation. Seules les empreintes
des invitations et des clés sont conservées dans le projet Mesa. Budget n'est pas utilisé.
