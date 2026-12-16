# Estrutura do diretório

```
.
├── src/
│   ├── index.ts
│   ├── server.ts
│   ├── config.ts
│   ├── composition-root.ts
│   ├── core/
│   ├── utils/                   helpers sem domínio
│   └── domains/lsp/
│       ├── index.ts             cria as MCP tools do domínio e reexporta as instruções
│       ├── instructions.ts      instruções para o modelo ex: "como usar as tools"
│       ├── errors.ts            erros de domínio (processo caído, timeout, erro do servidor, workspaceFolder vazio)
│       ├── clients/             LspServer (processo csharp-ls + JSON-RPC)
│       ├── services/
│       ├── schemas/             schema zod
│       ├── steps/               pipeline: resolver alvo, subir servidor, abrir arquivo, consultar, reiniciar
│       ├── tools/               MCP tools
│       └── output/              formatação do output
├── tests/                       testes
├── .claude/                     permissões do Claude Code para este projeto
├── .env.example                 modelo .env
├── .gitignore
├── LICENSE                      licença MIT
├── README.md                    o que é, dependências, instalação, MCP tools e known issues
├── STRUCTURE.md                 estrutura do diretório
├── eslint.config.js
├── package.json
├── package-lock.json
└── tsconfig.json
```
