<p align="center">
  <img src="./assets/icon.png" alt="Agent Skills Hub" width="96" height="96">
</p>

<h1 align="center">Agent Skills Hub</h1>

<p align="center">
  <strong>Painel visual local (zero dependências) para visualizar, auditar, editar e administrar Skills, Rules e Agents de IA.</strong>
</p>

<p align="center">
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%3E%3D20-0f766e?style=flat-square" alt="Node.js >= 20"></a>
  <a href="#arquitetura"><img src="https://img.shields.io/badge/dependencies-0-15803d?style=flat-square" alt="Zero Dependencies"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-1d4ed8?style=flat-square" alt="License: MIT"></a>
</p>

---

## Por que o Agent Skills Hub existe?

Projetos modernos com agentes de código acumulam dezenas de arquivos distribuídos entre `.claude/skills/`, `.agents/skills/`, `.agent/rules/`, `.codex/skills/`, `.cursor/`, `AGENTS.md`, `CLAUDE.md` e `GEMINI.md` — fora as skills globais em `~/`.

Sem uma visão visual dedicada, fica difícil:
- **Ler e revisar skills** de forma agradável (sem abrir pasta por pasta no Explorer).
- **Detectar `SKILL.md` quebrados** (sem frontmatter YAML ou sem `name`/`description`, que impedem carregamento em IDEs e agentes).
- **Saber se o projeto está unificado ou dessincronizado** entre ecossistemas (`.claude/skills` vs `.agents/skills` vs `.agents/skills.json` vs pastas legadas).
- **Criar, editar e limpar skills/rules** com segurança e pré-visualização imediata.

---

## Principais funcionalidades

| Recurso | O que faz na prática |
| :--- | :--- |
| **Cards ⇄ Lista** | Navegue por **Skills**, **Rules**, **Agents** e **Arquivos de raiz** com busca instantânea, filtros por ecossistema e ordenação por nome, data, alertas ou tamanho (`~tokens`). |
| **Leitor Markdown bonito** | Renderiza títulos, tabelas GFM, blocos de código, alertas, checklists e metadados YAML — com acesso em 1 clique aos arquivos auxiliares da skill (`references/`, `scripts/`). |
| **Editor split com preview ao vivo** | Edite o Markdown à esquerda e veja o resultado renderizado à direita em tempo real, com atalho `Ctrl+S`. |
| **Auditoria de saúde & sincronia** | Detecta frontmatter ausente/malformado, divergência de nome, cópias **dessincronizadas** (`.claude` ≠ `.agents`), skills só no **legado** e reconhece nativamente projetos unificados via **`.agents/skills.json`** (`✓ Unificada`). |
| **Sincronizar em 1 clique** | Executa `tools/skills/sync-skills.mjs` (se existir) ou espelha `.claude/skills` → `.agents/skills` automaticamente. |
| **CRUD guiado** | Crie Skills, Rules ou Agents já com frontmatter YAML válido e remova cópias específicas (ou a pasta completa) com confirmação segura. |
| **Multi-projeto + Escopo Global (`~/`)** | Troque entre projetos no topo e ative o toggle **Incluir globais** para enxergar também `~/.claude`, `~/.agents`, `~/.codex` e `~/.gemini`. |

### Como o hub enxerga seu ecossistema

```mermaid
flowchart TB
  HUB["Agent Skills Hub (127.0.0.1:4322)"]
  HUB --> P["Projeto ativo"]
  HUB --> G["Escopo Global (toggle ~/)"]

  P --> S[".claude/skills + .agents/skills.json<br/>(.agents, .agent, .codex, .cursor)"]
  P --> R["Rules (.agent/rules, .claude/rules, .cursor/rules)"]
  P --> A["Agents (.claude/agents, .agent/agents)"]
  P --> M["Raiz (AGENTS.md, CLAUDE.md, GEMINI.md, .cursorrules)"]

  G --> GS["~/.claude/skills · ~/.agents/skills<br/>~/.codex/skills · ~/.gemini/antigravity/skills"]
```

---

## Instalação e uso

**Requisitos:** [Node.js 20+](https://nodejs.org/). Nenhuma dependência npm precisa ser instalada.

```bash
git clone https://github.com/RafaelDVL/agent-skills-hub.git
cd agent-skills-hub
npm start
```

O painel sobe em `http://127.0.0.1:4322` e abre automaticamente no navegador padrão (porta separada do Git Worktree Hub para os dois rodarem juntos).

### Comando global no terminal (recomendado)

```bash
npm link
```

Depois basta rodar de qualquer pasta:

```bash
agent-skills-hub                         # Abre o último projeto salvo (ou o diretório atual)
agent-skills-hub /caminho/do/projeto     # Abre já apontando para um projeto específico
```

### Duplo-clique no Windows
Execute [abrir-skills-hub.bat](./abrir-skills-hub.bat) ou use um atalho na Área de Trabalho com `./assets/icon.ico`. Se o servidor já estiver rodando na porta `4322`, ele apenas abre uma nova aba.

### Opções da CLI

| Flag | Descrição | Padrão |
| :--- | :--- | :--- |
| `--port <num>` | Porta HTTP local | `4322` |
| `--project <caminho>` | Define o projeto ativo ao iniciar | Último salvo / diretório atual |
| `--no-open` | Inicia o servidor sem abrir o navegador | `false` |

---

## Segurança por padrão

- **Somente loopback:** servidor escuta exclusivamente em `127.0.0.1`.
- **Proteção contra CSRF local:** rotas de criação, edição, exclusão e sync exigem `X-Requested-With: agent-skills-hub`.
- **Allowlist rígida de caminhos:** leitura, escrita e exclusão só funcionam dentro de diretórios reconhecidos de skills/rules/agents ou arquivos de instrução de raiz — qualquer tentativa de *path traversal* retorna `403`.
- **Markdown seguro contra XSS:** todo HTML bruto é escapado antes da formatação e URLs são sanitizadas.

---

## Arquitetura

```text
agent-skills-hub/
├── assets/
│   ├── icon.png                 # Ícone do app (PNG)
│   └── icon.ico                 # Ícone para atalho do Windows
├── bin/cli.mjs                  # CLI (--port, --project, --no-open) e reuso de instância ativa
├── src/
│   ├── config.mjs               # Persistência local em ~/.agent-skills-hub/config.json
│   ├── frontmatter.mjs          # Parser, validador e serializador de frontmatter YAML
│   ├── skills-service.mjs       # Scanner multi-ecossistema, auditor de sincronia/.agents/skills.json e CRUD
│   └── server.mjs               # Servidor HTTP nativo + API REST JSON + arquivos estáticos
├── public/
│   ├── favicon.svg              # Favicon vetorial
│   ├── index.html               # Interface semântica com modais nativos <dialog>
│   ├── styles.css               # Design system claro/escuro com light-dark() e tipografia Markdown
│   ├── markdown.js              # Renderizador Markdown zero-dep seguro contra XSS
│   └── app.js                   # Filtros, leitor, editor split com preview e CRUD
├── tests/
│   └── skills-service.test.mjs  # Testes unitários e de integração com node:test
└── abrir-skills-hub.bat         # Atalho rápido para Windows
```

---

## Testes

```bash
npm test
```

---

## Ferramenta irmã

- [**Git Worktree Hub**](https://github.com/RafaelDVL/git-worktree-hub) — painel visual local (zero dependências) para gerenciar **worktrees e branches Git** com clareza de alterações pendentes, datas reais e exclusão segura em 2 etapas.

## Licença

Distribuído sob a licença [MIT](./LICENSE).
