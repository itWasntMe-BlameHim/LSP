# MCP LSP

## O que é

Servidor MCP que expõe o language server do C# (`csharp-ls`) como tools, com o repositório e a solution escolhidos **em cada chamada**.

O tool `LSP` embutido do Claude Code roteia por extensão de arquivo: só um language server atende `.cs` por sessão, e o plugin só funciona quando o agente roda no diretório do projeto. Aqui, cada chamada informa `workspaceFolder` e `solution`, e o servidor mantém um processo `csharp-ls` por par, vivo e reaproveitado. O agente consulta qualquer repositório C# a partir de qualquer diretório, inclusive mais de um repositório na mesma sessão, sem misturar os índices.

Por ser tool de MCP e não o tool `LSP`, também chega aos subagentes e teammates, que não recebem o `LSP` embutido.

## Dependências

<details>
<summary>Clique para expandir</summary>

| Dependência              | Versão            | Para quê                       | Download                                                                  |
| ------------------------ | ----------------- | ------------------------------ | ------------------------------------------------------------------------- |
| Node.js (inclui o `npm`) | 22.13+, 24 ou 26+ | Compilar e rodar o servidor    | [nodejs.org](https://nodejs.org/en/download)                              |
| .NET SDK                 | 10                | Instalar e rodar o `csharp-ls` | [dotnet.microsoft.com](https://dotnet.microsoft.com/download/dotnet/10.0) |
| `csharp-ls`              | 0.27.0            | Language server do C#          | [csharp-ls](#instalar-o-csharp-ls)                                        |

> Observações:
>
> - `Node 23` e `Node 25` não funcionam com as ferramentas de lint e de teste.
> - O `.NET SDK 10` também carrega projetos de versões anteriores (ex.: `net8.0`). Instale outro SDK só para projetos de versão mais nova que o `.NET 10`, ou quando o `global.json` do repositório fixar a versão do SDK.
> - Projetos .NET Framework no formato antigo (`.csproj` sem `Sdk=`) só carregam no Windows, com Visual Studio ou Build Tools for Visual Studio instalado e o targeting pack da versão do framework.

</details>

## Instalação

1º Clone o repositório:

```bash
git clone https://github.com/itWasntMe-BlameHim/LSP.git
cd LSP
```

<details>
<summary><a id="instalar-o-csharp-ls"></a>2º Instalar o csharp-ls</summary>

1. Instale:

   ```bash
   dotnet tool install --global csharp-ls --version 0.27.0
   ```

2. Confira:

   ```bash
   csharp-ls --version
   ```

   > Se o comando não for encontrado, a pasta `%USERPROFILE%\.dotnet\tools` (Windows) ou `~/.dotnet/tools` (Linux/macOS) não está no PATH. Adicione a pasta ao PATH ou informe o caminho completo no `.env`:
   >
   > ```env
   > LSP_MCP_COMMAND=C:\Users\<usuário>\.dotnet\tools\csharp-ls.exe
   > ```

</details>

<details>
<summary>3º .env</summary>

O `.env` é obrigatório: é nele que ficam os repositórios em que você trabalha (`LSP_MCP_WARMUP`).

1. Na raiz do projeto clonado, crie o `.env` a partir do modelo:

   ```bash
   cp .env.example .env
   ```

2. Preencha as variáveis:

   | Variável          | Padrão                      | Para que serve                                                                                                           |
   | ----------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
   | `LSP_MCP_COMMAND` | `csharp-ls`                 | Executável do language server. Use o caminho completo se o `csharp-ls` não estiver no PATH                               |
   | `LSP_MCP_WARMUP`  | `workspaceFolder\|solution` | Repositórios em que você trabalha, carregados já no boot do MCP para a primeira consulta não esperar a carga da solution |

   O `LSP_MCP_WARMUP` recebe pares `workspaceFolder|solution`, separados por `;`. A solution é opcional:

   ```env
   LSP_MCP_WARMUP=C:\repos\MyApp|C:\repos\MyApp\Project.sln;C:\repos\OutroApp|C:\repos\OutroApp\Project.sln; ...
   ```

   > O `.env.example` vem com pares de exemplo. Troque pelos caminhos dos repositórios em que você trabalha.

> Se o MCP já estiver registrado, reconecte-o depois de alterar o `.env` (`/mcp` no Claude Code ou uma nova sessão): o `.env` só é lido quando o servidor sobe.
>
> Variável definida no ambiente do sistema tem prioridade sobre o `.env`. Valor inválido impede o servidor de subir, e o `claude mcp list` passa a mostrar `lsp` com falha.

</details>

<details>
<summary>4º Instalar o MCP</summary>

1. Instale as dependências e compile:

   ```bash
   npm install
   npm run build
   ```

   O build compila `src/` para `dist/`. Depois de atualizar o código (`git pull`), rode `npm run build` de novo.

2. Registre o servidor no Claude Code com escopo de usuário, para ele ficar disponível em qualquer diretório:

   ```bash
   claude mcp add --scope user lsp -- node <caminho-do-clone>/dist/index.js
   ```

   > Troque `<caminho-do-clone>` pelo caminho absoluto da pasta clonada, por exemplo `C:/Tools/LSP`. Sem `--scope user`, o registro vale só para o diretório atual.

3. Confira se o servidor conecta:

   ```bash
   claude mcp list
   ```

   > A lista deve mostrar `lsp` como conectado.

</details>

## MCP Tools

| Tool               | Funcionalidade                                                |
| ------------------ | ------------------------------------------------------------- |
| `document_symbol`  | Árvore de símbolos de um arquivo                              |
| `workspace_symbol` | Busca símbolo por nome dentro de um projeto                   |
| `definition`       | Onde o símbolo na posição está definido                       |
| `references`       | Todas as referências ao símbolo na posição                    |
| `hover`            | Tipo e documentação do símbolo na posição                     |
| `status`           | Estado dos processos, código de saída e últimas linhas de log |
| `restart`          | Encerra e sobe de novo o servidor de um par                   |

## Known Issues

<details>
<summary>Clique para expandir</summary>

- `WARM_UP_QUERY` (`lsp-server.client.ts`): a consulta de aquecimento não casa com nenhum símbolo porque a query vazia casa com tudo e ocupa o csharp-ls por segundos, competindo com as consultas reais.
- `WORKSPACE_SYMBOL_LIMIT` (`lsp-server.client.ts`): o csharp-ls corta `workspace/symbol` em 100 resultados, valor fixo e não configurável (`Seq.truncate 100` em `Handlers/WorkspaceSymbol.fs`); atingir o limite marca a lista como `truncated`.
- Resultado vazio não distingue "não existe" de "servidor morreu", e o `status` separa os dois casos mostrando `state`, `exitCode` e as últimas linhas do processo; solution grande pode passar do `LSP_MCP_READY_TIMEOUT_MS`, e aí a primeira consulta volta vazia e a seguinte funciona; os logs do próprio MCP vão para o stderr.

</details>
