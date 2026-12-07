# Agent Skills Hub

[![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20-0f766e?style=flat-square)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-15803d?style=flat-square)](#arquitetura)
[![License: MIT](https://img.shields.io/badge/license-MIT-1d4ed8?style=flat-square)](./LICENSE)

Painel visual local, leve e **sem dependências externas** para visualizar, auditar, sincronizar e administrar **Skills**, **Rules**, **Agents** e arquivos de instrução de IA (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.cursorrules`).

Feito para quem usa múltiplos ecossistemas de agentes de código (**Claude Code**, **Antigravity**, **Codex**, **Cursor**) e cansou de navegar pastas ocultas (`.claude/`, `.agents/`, `.agent/`, `.codex/`) para descobrir o que existe, o que está quebrado ou fora de sincronia.

---

## Funcionalidades

- **Visualização bonita em Cards ou Lista:** navegue por todas as *Skills*, *Rules*, *Agents* e arquivos de raiz do projeto com busca instantânea, filtros por tipo/ecossistema e ordenação por nome, data, alertas ou tamanho aproximado em tokens.
- **Leitor Markdown integrado + arquivos extras:** clique em qualquer card para ler o Markdown renderizado (títulos, tabelas, blocos de código, alertas, checklists) e abrir arquivos auxiliares da skill (`references/`, `scripts/`) sem sair do painel.
- **Editor lado a lado com pré-visualização ao vivo:** edite qualquer skill/rule diretamente no navegador com preview em tempo real e atalho `Ctrl+S`.
- **Auditoria automática de saúde e sincronia:**
  - Detecta `SKILL.md` sem cabeçalho YAML frontmatter ou com `name`/`description` ausentes.
  - Agrupa cópias espelhadas (ex.: `.claude/skills` ↔ `.agents/skills`) num único card com badge **`Sincronizada`** ou alerta **`Dessincronizada`** / **`Falta espelho`**.
  - Sinaliza skills que só existem em pastas legadas (`.agent/skills`, `.codex/skills`).
  - Botão **`Sincronizar`** em 1 clique (executa `tools/skills/sync-skills.mjs` se existir no projeto, ou espelha `.claude/skills` → `.agents/skills`).
- **Criação e remoção guiadas:** crie novas Skills, Rules ou Agents já com frontmatter YAML válido e remova cópias específicas (ou a pasta completa) com confirmação segura.
- **Multi-projeto + Escopo Global (`~/`):** alterne entre projetos no topo e ative o toggle **Incluir globais** para enxergar também skills e rules globais da máquina (`~/.claude`, `~/.agents`, `~/.codex`, `~/.gemini`).

---

## Requisitos

- [Node.js 20+](https://nodejs.org/)

> Nenhuma instalação de pacotes (`npm install`) é necessária — usa apenas módulos nativos do Node.js.

---

## Como usar

### 1. Clonar o repositório
```bash
git clone https://github.com/<seu-usuario>/agent-skills-hub.git
cd agent-skills-hub
```

### 2. Iniciar pelo terminal
```bash
npm start
```
O painel sobe em `http://127.0.0.1:4322` e abre automaticamente no navegador padrão.

### 3. Ativar o comando global (recomendado)
```bash
npm link
```
Depois basta rodar de qualquer pasta:
```bash
# Abre o último projeto salvo (ou detecta o diretório atual)
agent-skills-hub

# Ou abre apontando para um projeto específico
agent-skills-hub /caminho/do/projeto
```

### 4. Duplo-clique no Windows
Execute [abrir-skills-hub.bat](./abrir-skills-hub.bat) (ou crie um atalho na Área de Trabalho). Se já houver uma instância rodando na porta `4322`, ele apenas abre o navegador sem duplicar o servidor.

### Opções da CLI

| Flag | Descrição | Padrão |
| :--- | :--- | :--- |
| `--port <num>` | Porta HTTP local | `4322` |
| `--project <caminho>` | Define o projeto ativo ao abrir | Último salvo / diretório atual |
| `--no-open` | Inicia o servidor sem abrir o navegador | `false` |

---

## Segurança por padrão

- **Somente loopback:** servidor escuta exclusivamente em `127.0.0.1`.
- **Proteção contra CSRF local:** rotas de escrita/exclusão exigem o cabeçalho `X-Requested-With: agent-skills-hub`.
- **Allowlist rígida de caminhos:** leitura, edição e exclusão só funcionam dentro de diretórios reconhecidos de skills/rules/agents ou arquivos de instrução de raiz — qualquer tentativa de *path traversal* é bloqueada com HTTP `403`.
- **Renderização Markdown segura contra XSS:** todo HTML bruto é escapado antes da formatação e URLs são sanitizadas.

---

## Arquitetura

```text
agent-skills-hub/
├── bin/cli.mjs                # CLI (--port, --project, --no-open) e reuso de instância ativa
├── src/
│   ├── config.mjs             # Persistência de projetos em ~/.agent-skills-hub/config.json
│   ├── frontmatter.mjs        # Parser, validador e serializador de frontmatter YAML
│   ├── skills-service.mjs     # Scanner multi-ecossistema, auditor de sincronia e CRUD seguro
│   └── server.mjs             # Servidor HTTP nativo + API REST JSON + arquivos estáticos
├── public/
│   ├── index.html             # Interface semântica com modais nativos <dialog>
│   ├── styles.css             # Design system claro/escuro com light-dark() e tipografia Markdown
│   ├── markdown.js            # Renderizador Markdown zero-dep seguro contra XSS
│   └── app.js                 # Filtros, leitor, editor split com preview e CRUD
├── tests/
│   └── skills-service.test.mjs # Testes unitários e de integração com node:test
└── abrir-skills-hub.bat       # Atalho para Windows
```

---

## Testes

```bash
npm test
```

---

## Licença

Distribuído sob a licença [MIT](./LICENSE).
