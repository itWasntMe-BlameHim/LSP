export const LSP_INSTRUCTIONS = `LSP (csharp-ls) para repositórios C#.

Use estas tools no lugar de Grep/Glob quando a pergunta for sobre símbolo, tipo, definição, referência ou estrutura de código C#. Grep continua melhor para texto livre, string literal e arquivo que não seja .cs.

Alvo (obrigatório em toda consulta; status não recebe alvo):
- workspaceFolder: raiz do repositório.
- solution: caminho do .sln. Opcional, mas informe sempre — sem ele o csharp-ls escolhe uma sozinho.

Cada par (workspaceFolder, solution) tem seu próprio processo e seu próprio índice. Uma consulta em um par nunca retorna símbolo de outro: para procurar em dois repositórios, faça uma chamada para cada.

line e character são 1-based, como aparecem no editor.

Os pares configurados para aquecimento começam a carregar a solution no boot do MCP, antes da primeira consulta; uma consulta feita logo após o boot espera essa carga terminar. Os demais pares só carregam a solution na primeira consulta, que pode levar alguns minutos em solutions grandes. Depois da carga, as consultas respondem em poucos segundos.

Resultado vazio não distingue "não existe" de "servidor morreu". Antes de concluir que um símbolo não existe, chame status: ele mostra state, exitCode e as últimas linhas que o processo escreveu. Use restart depois de alterar .csproj ou quando status mostrar o processo caído.

Projetos que não são de linguagem, como docker-compose.dcproj, são ignorados. Avisos de auditoria do NuGet (pacote com vulnerabilidade conhecida) aparecem nos logs do status como falha do MSBuild, mas não impedem a indexação do projeto.`
