import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { buildMarkdownWithFrontmatter, parseFrontmatter, validateDocument } from './frontmatter.mjs';

const execFileAsync = promisify(execFile);

const PROJECT_SKILL_ROOTS = [
  { rel: '.claude/skills', ecosystem: 'claude', role: 'primary' },
  { rel: '.agents/skills', ecosystem: 'agents', role: 'mirror' },
  { rel: '.agent/skills', ecosystem: 'agent', role: 'legacy' },
  { rel: '.codex/skills', ecosystem: 'codex', role: 'legacy' },
  { rel: '.cursor/skills', ecosystem: 'cursor', role: 'secondary' },
];

const PROJECT_RULE_ROOTS = [
  { rel: '.agent/rules', ecosystem: 'agent' },
  { rel: '.claude/rules', ecosystem: 'claude' },
  { rel: '.cursor/rules', ecosystem: 'cursor' },
];

const PROJECT_AGENT_ROOTS = [
  { rel: '.claude/agents', ecosystem: 'claude' },
  { rel: '.agent/agents', ecosystem: 'agent' },
];

const PROJECT_ROOT_INSTRUCTIONS = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules'];

function getGlobalRoots() {
  const home = os.homedir();
  return {
    skills: [
      { dir: path.join(home, '.claude', 'skills'), ecosystem: 'claude', label: '~/.claude/skills' },
      { dir: path.join(home, '.agents', 'skills'), ecosystem: 'agents', label: '~/.agents/skills' },
      { dir: path.join(home, '.codex', 'skills'), ecosystem: 'codex', label: '~/.codex/skills' },
      { dir: path.join(home, '.gemini', 'antigravity', 'skills'), ecosystem: 'antigravity', label: '~/.gemini/antigravity/skills' },
    ],
    rules: [
      { dir: path.join(home, '.gemini', 'antigravity', 'global_workflows'), ecosystem: 'antigravity', label: '~/.gemini/antigravity/global_workflows' },
      { dir: path.join(home, '.claude', 'rules'), ecosystem: 'claude', label: '~/.claude/rules' },
    ],
    rootFiles: [
      { file: path.join(home, '.claude', 'CLAUDE.md'), ecosystem: 'claude', label: '~/.claude/CLAUDE.md' },
      { file: path.join(home, '.gemini', 'GEMINI.md'), ecosystem: 'antigravity', label: '~/.gemini/GEMINI.md' },
    ],
  };
}

function sha256Normalized(text) {
  return crypto.createHash('sha256').update(String(text || '').replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

function normalizeForCompare(p) {
  return path.resolve(p).replace(/\\/g, '/').toLowerCase();
}

function isInsideDir(targetPath, parentDir) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function getAllowedRoots(projectPath) {
  const dirs = [];
  const exactFiles = [];

  if (projectPath) {
    const resolved = path.resolve(projectPath);
    for (const r of [...PROJECT_SKILL_ROOTS, ...PROJECT_RULE_ROOTS, ...PROJECT_AGENT_ROOTS]) {
      dirs.push(path.join(resolved, r.rel));
    }
    for (const f of PROJECT_ROOT_INSTRUCTIONS) {
      exactFiles.push(path.join(resolved, f));
    }
  }

  const globalRoots = getGlobalRoots();
  for (const r of [...globalRoots.skills, ...globalRoots.rules]) {
    dirs.push(r.dir);
  }
  for (const f of globalRoots.rootFiles) {
    exactFiles.push(f.file);
  }

  return { dirs, exactFiles };
}

export function assertAllowedAgentPath(projectPath, targetPath) {
  if (!targetPath) {
    const err = new Error('Caminho de arquivo não informado.');
    err.statusCode = 400;
    throw err;
  }
  const resolved = path.resolve(targetPath);
  const { dirs, exactFiles } = getAllowedRoots(projectPath);

  if (exactFiles.some((f) => normalizeForCompare(f) === normalizeForCompare(resolved))) {
    return resolved;
  }
  if (dirs.some((d) => isInsideDir(resolved, d))) {
    return resolved;
  }

  const err = new Error(`Acesso bloqueado: o caminho não pertence a uma pasta reconhecida de skills/rules/agents (${resolved}).`);
  err.statusCode = 403;
  throw err;
}

function listExtraFiles(skillDir) {
  const results = [];
  function walk(dir) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const rel = path.relative(skillDir, full).replace(/\\/g, '/');
        if (rel.toLowerCase() === 'skill.md') continue;
        results.push({ rel, path: full });
      }
    }
  }
  walk(skillDir);
  return results.sort((a, b) => a.rel.localeCompare(b.rel));
}

function computeStats(rawContent, stat) {
  const text = String(rawContent || '');
  const lines = text ? text.split(/\r?\n/).length : 0;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const chars = text.length;
  return {
    lines,
    words,
    chars,
    approxTokens: Math.ceil(chars / 4),
    updatedAt: stat ? stat.mtime.toISOString() : null,
  };
}

function extractHeadingTitle(body, fallback) {
  const match = String(body || '').match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

function extractExcerpt(parsed) {
  if (parsed.data.description) return String(parsed.data.description).trim();
  const lines = String(parsed.body || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('---') && !l.startsWith('>'));
  return lines[0] || '';
}

function scanSkillFolder(baseDir, { ecosystem, role, scope, displayRoot }) {
  if (!fs.existsSync(baseDir)) return [];
  let entries = [];
  try {
    entries = fs.readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const skillDir = path.join(baseDir, entry.name);
    const skillFile = path.join(skillDir, 'SKILL.md');
    if (!fs.existsSync(skillFile)) continue;

    try {
      const raw = fs.readFileSync(skillFile, 'utf8');
      const stat = fs.statSync(skillFile);
      const parsed = parseFrontmatter(raw);
      const issues = validateDocument({ kind: 'skill', folderName: entry.name, parsed });
      const extraFiles = listExtraFiles(skillDir);

      found.push({
        slug: entry.name,
        kind: 'skill',
        scope,
        ecosystem,
        role: role || 'primary',
        displayRoot,
        dirPath: skillDir,
        filePath: skillFile,
        relPath: `${displayRoot}/${entry.name}/SKILL.md`,
        hash: sha256Normalized(raw),
        title: parsed.data.name || extractHeadingTitle(parsed.body, entry.name),
        description: extractExcerpt(parsed),
        frontmatter: parsed.data,
        hasFrontmatter: parsed.hasFrontmatter,
        issues,
        extraFiles,
        stats: computeStats(raw, stat),
      });
    } catch {
      // skip unreadable
    }
  }
  return found;
}

function scanMarkdownDir(baseDir, { kind, ecosystem, scope, displayRoot }) {
  if (!fs.existsSync(baseDir)) return [];
  let entries = [];
  try {
    entries = fs.readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const found = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
    const filePath = path.join(baseDir, entry.name);
    const slug = entry.name.replace(/\.md$/i, '');
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const stat = fs.statSync(filePath);
      const parsed = parseFrontmatter(raw);
      const issues = validateDocument({ kind, folderName: slug, parsed });
      const stats = computeStats(raw, stat);
      const copy = {
        ecosystem,
        role: 'primary',
        filePath,
        dirPath: baseDir,
        relPath: `${displayRoot}/${entry.name}`,
        issues,
        extraFiles: [],
        stats,
      };

      found.push({
        id: `${scope}:${kind}:${ecosystem}:${slug}`,
        slug,
        kind,
        scope,
        title: parsed.data.name || extractHeadingTitle(parsed.body, slug),
        description: extractExcerpt(parsed),
        frontmatter: parsed.data,
        hasFrontmatter: parsed.hasFrontmatter,
        ecosystems: [ecosystem],
        syncStatus: 'na',
        issues,
        stats,
        extraFilesCount: 0,
        primaryCopy: copy,
        copies: [copy],
      });
    } catch {
      // skip
    }
  }
  return found;
}

function scanRootInstruction(filePath, { ecosystem, scope, label }) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const stat = fs.statSync(filePath);
    const parsed = parseFrontmatter(raw);
    const name = path.basename(filePath);
    const stats = computeStats(raw, stat);
    const copy = {
      ecosystem,
      role: 'primary',
      filePath,
      dirPath: path.dirname(filePath),
      relPath: label || name,
      issues: [],
      extraFiles: [],
      stats,
    };

    return {
      id: `${scope}:root:${name}`,
      slug: name,
      kind: 'root',
      scope,
      title: name,
      description: extractExcerpt(parsed) || 'Arquivo de instruções de raiz para agentes.',
      frontmatter: parsed.data,
      hasFrontmatter: parsed.hasFrontmatter,
      ecosystems: [ecosystem],
      syncStatus: 'na',
      issues: [],
      stats,
      extraFilesCount: 0,
      primaryCopy: copy,
      copies: [copy],
    };
  } catch {
    return null;
  }
}

function readAgentsSkillsManifest(projectPath) {
  const manifestPath = path.join(projectPath, '.agents', 'skills.json');
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    const paths = entries
      .map((e) => (e && typeof e.path === 'string' ? e.path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '') : null))
      .filter(Boolean);
    return { manifestPath, paths };
  } catch {
    return null;
  }
}

function mergeSkillCopies(rawCopies, { scope, hasPrimaryRoot, hasMirrorRoot, unifiedRoots = new Set() }) {
  const bySlug = new Map();
  for (const copy of rawCopies) {
    if (!bySlug.has(copy.slug)) bySlug.set(copy.slug, []);
    bySlug.get(copy.slug).push(copy);
  }

  const rolePriority = { primary: 0, mirror: 1, secondary: 2, legacy: 3 };
  const merged = [];

  for (const [slug, copies] of bySlug.entries()) {
    copies.sort((a, b) => (rolePriority[a.role] ?? 9) - (rolePriority[b.role] ?? 9));
    const primary = copies[0];
    const claudeCopy = copies.find((c) => c.ecosystem === 'claude');
    const agentsCopy = copies.find((c) => c.ecosystem === 'agents');
    const legacyCopies = copies.filter((c) => c.role === 'legacy');

    const combinedIssues = [...primary.issues];
    let syncStatus = 'standalone';

    if (scope === 'project' && unifiedRoots.has(primary.displayRoot)) {
      syncStatus = 'unified';
    } else if (scope === 'project' && hasPrimaryRoot && hasMirrorRoot) {
      if (claudeCopy && agentsCopy) {
        if (claudeCopy.hash === agentsCopy.hash) {
          syncStatus = 'synced';
        } else {
          syncStatus = 'out-of-sync';
          combinedIssues.push({
            severity: 'warn',
            code: 'out-of-sync',
            message: 'Conteúdo diferente entre .claude/skills e .agents/skills. Rode "Sincronizar".',
          });
        }
      } else if (claudeCopy && !agentsCopy) {
        syncStatus = 'missing-mirror';
        combinedIssues.push({
          severity: 'warn',
          code: 'missing-mirror',
          message: 'Existe em .claude/skills mas ainda não foi espelhada em .agents/skills.',
        });
      } else if (!claudeCopy && agentsCopy) {
        syncStatus = 'mirror-only';
        combinedIssues.push({
          severity: 'warn',
          code: 'mirror-only',
          message: 'Existe apenas em .agents/skills (ausente na fonte .claude/skills).',
        });
      }
    }

    if (scope === 'project' && !claudeCopy && !agentsCopy && legacyCopies.length > 0) {
      syncStatus = 'legacy-only';
      combinedIssues.push({
        severity: 'info',
        code: 'legacy-only',
        message: `Skill apenas em pasta legada (${legacyCopies.map((c) => `.${c.ecosystem}/skills`).join(', ')}).`,
      });
    }

    for (const c of copies.slice(1)) {
      for (const iss of c.issues) {
        if (iss.severity === 'error' && !combinedIssues.some((x) => x.code === iss.code)) {
          combinedIssues.push({ ...iss, message: `[.${c.ecosystem}] ${iss.message}` });
        }
      }
    }

    const latestUpdatedAt = copies
      .map((c) => c.stats.updatedAt)
      .filter(Boolean)
      .sort()
      .pop() || null;

    const mappedCopies = copies.map((c) => ({
      ecosystem: c.ecosystem,
      role: c.role,
      filePath: c.filePath,
      dirPath: c.dirPath,
      relPath: c.relPath,
      issues: c.issues,
      extraFiles: c.extraFiles,
      stats: c.stats,
    }));

    merged.push({
      id: `${scope}:skill:${slug}`,
      slug,
      kind: 'skill',
      scope,
      title: primary.title,
      description: primary.description,
      frontmatter: primary.frontmatter,
      hasFrontmatter: primary.hasFrontmatter,
      ecosystems: copies.map((c) => c.ecosystem),
      syncStatus,
      issues: combinedIssues,
      stats: { ...primary.stats, updatedAt: latestUpdatedAt },
      extraFilesCount: primary.extraFiles.length,
      primaryCopy: mappedCopies[0],
      copies: mappedCopies,
    });
  }

  return merged;
}

export function inspectWorkspace(projectPath, { includeGlobal = false } = {}) {
  const startedAt = Date.now();
  const resolved = projectPath ? path.resolve(projectPath) : null;
  if (resolved && !fs.existsSync(resolved)) {
    throw new Error(`Diretório do projeto não encontrado: ${resolved}`);
  }

  const items = [];
  let canSync = false;
  let hasSyncScript = false;
  let unifiedViaManifest = false;

  if (resolved) {
    const hasClaudeSkills = fs.existsSync(path.join(resolved, '.claude', 'skills'));
    const hasAgentsSkills = fs.existsSync(path.join(resolved, '.agents', 'skills'));
    const manifest = readAgentsSkillsManifest(resolved);
    const unifiedRoots = new Set(manifest?.paths || []);
    unifiedViaManifest = Boolean(manifest && manifest.paths.length > 0 && !hasAgentsSkills);
    hasSyncScript = fs.existsSync(path.join(resolved, 'tools', 'skills', 'sync-skills.mjs'));
    canSync = !unifiedViaManifest && (hasSyncScript || (hasClaudeSkills && hasAgentsSkills));

    const projectSkillCopies = [];
    for (const root of PROJECT_SKILL_ROOTS) {
      projectSkillCopies.push(
        ...scanSkillFolder(path.join(resolved, root.rel), {
          ecosystem: root.ecosystem,
          role: root.role,
          scope: 'project',
          displayRoot: root.rel,
        })
      );
    }

    items.push(
      ...mergeSkillCopies(projectSkillCopies, {
        scope: 'project',
        hasPrimaryRoot: hasClaudeSkills,
        hasMirrorRoot: hasAgentsSkills,
        unifiedRoots,
      })
    );

    for (const root of PROJECT_RULE_ROOTS) {
      items.push(
        ...scanMarkdownDir(path.join(resolved, root.rel), {
          kind: 'rule',
          ecosystem: root.ecosystem,
          scope: 'project',
          displayRoot: root.rel,
        })
      );
    }

    for (const root of PROJECT_AGENT_ROOTS) {
      items.push(
        ...scanMarkdownDir(path.join(resolved, root.rel), {
          kind: 'agent',
          ecosystem: root.ecosystem,
          scope: 'project',
          displayRoot: root.rel,
        })
      );
    }

    for (const filename of PROJECT_ROOT_INSTRUCTIONS) {
      const item = scanRootInstruction(path.join(resolved, filename), {
        ecosystem: 'root',
        scope: 'project',
        label: filename,
      });
      if (item) items.push(item);
    }
  }

  if (includeGlobal) {
    const g = getGlobalRoots();
    const globalSkillCopies = [];
    for (const root of g.skills) {
      globalSkillCopies.push(
        ...scanSkillFolder(root.dir, {
          ecosystem: root.ecosystem,
          role: 'primary',
          scope: 'global',
          displayRoot: root.label,
        })
      );
    }
    items.push(
      ...mergeSkillCopies(globalSkillCopies, {
        scope: 'global',
        hasPrimaryRoot: false,
        hasMirrorRoot: false,
      })
    );

    for (const root of g.rules) {
      items.push(
        ...scanMarkdownDir(root.dir, {
          kind: 'rule',
          ecosystem: root.ecosystem,
          scope: 'global',
          displayRoot: root.label,
        })
      );
    }

    for (const rf of g.rootFiles) {
      const item = scanRootInstruction(rf.file, {
        ecosystem: rf.ecosystem,
        scope: 'global',
        label: rf.label,
      });
      if (item) items.push(item);
    }
  }

  items.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));

  const summary = {
    total: items.length,
    skills: items.filter((i) => i.kind === 'skill').length,
    rules: items.filter((i) => i.kind === 'rule').length,
    agents: items.filter((i) => i.kind === 'agent').length,
    root: items.filter((i) => i.kind === 'root').length,
    alerts: items.filter((i) => i.issues.length > 0).length,
    errors: items.filter((i) => i.issues.some((iss) => iss.severity === 'error')).length,
    outOfSync: items.filter(
      (i) => i.syncStatus === 'out-of-sync' || i.syncStatus === 'missing-mirror' || i.syncStatus === 'mirror-only'
    ).length,
    globalCount: items.filter((i) => i.scope === 'global').length,
  };

  return {
    projectPath: resolved,
    projectName: resolved ? path.basename(resolved) : 'Global',
    includeGlobal,
    canSync,
    hasSyncScript,
    unifiedViaManifest,
    durationMs: Date.now() - startedAt,
    summary,
    items,
  };
}

export function readDocument(projectPath, filePath) {
  const safePath = assertAllowedAgentPath(projectPath, filePath);
  if (!fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
    const err = new Error(`Arquivo não encontrado: ${safePath}`);
    err.statusCode = 404;
    throw err;
  }

  const raw = fs.readFileSync(safePath, 'utf8');
  const stat = fs.statSync(safePath);
  const parsed = parseFrontmatter(raw);
  const isSkill = path.basename(safePath).toLowerCase() === 'skill.md';
  const folderName = isSkill ? path.basename(path.dirname(safePath)) : path.basename(safePath, '.md');
  const issues = isSkill ? validateDocument({ kind: 'skill', folderName, parsed }) : [];
  const extraFiles = isSkill ? listExtraFiles(path.dirname(safePath)) : [];

  return {
    filePath: safePath,
    raw,
    body: parsed.body,
    frontmatter: parsed.data,
    hasFrontmatter: parsed.hasFrontmatter,
    issues,
    extraFiles,
    stats: computeStats(raw, stat),
  };
}

export function createDocument(projectPath, { kind, ecosystem, slug, description = '', trigger = '', body = '' }) {
  if (!projectPath) throw new Error('Selecione um projeto antes de criar um novo arquivo.');
  const resolved = path.resolve(projectPath);

  const cleanSlug = String(slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleanSlug) {
    throw new Error('Informe um slug válido (letras minúsculas, números e hífen).');
  }

  let targetFile = '';
  let content = '';

  if (kind === 'skill') {
    const ecoRoot = PROJECT_SKILL_ROOTS.find((r) => r.ecosystem === ecosystem) || PROJECT_SKILL_ROOTS[0];
    targetFile = path.join(resolved, ecoRoot.rel, cleanSlug, 'SKILL.md');
    if (fs.existsSync(targetFile)) {
      throw new Error(`Já existe uma skill com o slug "${cleanSlug}" em ${ecoRoot.rel}.`);
    }
    const defaultBody =
      body.trim() ||
      `# ${cleanSlug}\n\n## Quando usar\n- Descreva os cenários em que esta skill deve ser consultada.\n\n## Regras principais\n- ...\n`;
    content = buildMarkdownWithFrontmatter(
      {
        name: cleanSlug,
        description: description.trim() || `Instruções e convenções de ${cleanSlug}.`,
      },
      defaultBody
    );
  } else if (kind === 'rule') {
    const ecoRoot = PROJECT_RULE_ROOTS.find((r) => r.ecosystem === ecosystem) || PROJECT_RULE_ROOTS[0];
    targetFile = path.join(resolved, ecoRoot.rel, `${cleanSlug}.md`);
    if (fs.existsSync(targetFile)) {
      throw new Error(`Já existe uma rule "${cleanSlug}.md" em ${ecoRoot.rel}.`);
    }
    const defaultBody = body.trim() || `# ${cleanSlug}\n\nDescreva as diretrizes obrigatórias desta rule.\n`;
    content = trigger ? buildMarkdownWithFrontmatter({ trigger }, defaultBody) : defaultBody;
  } else if (kind === 'agent') {
    const ecoRoot = PROJECT_AGENT_ROOTS.find((r) => r.ecosystem === ecosystem) || PROJECT_AGENT_ROOTS[0];
    targetFile = path.join(resolved, ecoRoot.rel, `${cleanSlug}.md`);
    if (fs.existsSync(targetFile)) {
      throw new Error(`Já existe um agente "${cleanSlug}.md" em ${ecoRoot.rel}.`);
    }
    const defaultBody = body.trim() || `# ${cleanSlug}\n\nDefina o papel e responsabilidades deste agente.\n`;
    content = buildMarkdownWithFrontmatter(
      {
        name: cleanSlug,
        description: description.trim() || `Agente especialista em ${cleanSlug}.`,
      },
      defaultBody
    );
  } else {
    throw new Error(`Tipo inválido: ${kind}`);
  }

  assertAllowedAgentPath(resolved, targetFile);
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  fs.writeFileSync(targetFile, content, 'utf8');

  return readDocument(resolved, targetFile);
}

export function updateDocument(projectPath, { filePath, content }) {
  const safePath = assertAllowedAgentPath(projectPath, filePath);
  if (!fs.existsSync(safePath)) {
    const err = new Error(`Arquivo não encontrado: ${safePath}`);
    err.statusCode = 404;
    throw err;
  }
  fs.writeFileSync(safePath, String(content ?? ''), 'utf8');
  return readDocument(projectPath, safePath);
}

export function deleteDocument(projectPath, { filePath, deleteParentFolder = false }) {
  const safePath = assertAllowedAgentPath(projectPath, filePath);
  if (!fs.existsSync(safePath)) {
    const err = new Error(`Arquivo não encontrado: ${safePath}`);
    err.statusCode = 404;
    throw err;
  }

  const isSkill = path.basename(safePath).toLowerCase() === 'skill.md';
  if (isSkill && deleteParentFolder) {
    const skillDir = path.dirname(safePath);
    assertAllowedAgentPath(projectPath, skillDir);
    fs.rmSync(skillDir, { recursive: true, force: true });
    return { ok: true, deleted: skillDir };
  }

  fs.unlinkSync(safePath);
  return { ok: true, deleted: safePath };
}

export async function syncProjectSkills(projectPath) {
  if (!projectPath) throw new Error('Nenhum projeto selecionado.');
  const resolved = path.resolve(projectPath);
  const scriptPath = path.join(resolved, 'tools', 'skills', 'sync-skills.mjs');

  if (fs.existsSync(scriptPath)) {
    const { stdout, stderr } = await execFileAsync(process.execPath, [scriptPath], {
      cwd: resolved,
      encoding: 'utf8',
      windowsHide: true,
    });
    return { ok: true, mode: 'script', output: (stdout || stderr || 'Sincronizado.').trim() };
  }

  const sourceDir = path.join(resolved, '.claude', 'skills');
  const mirrorDir = path.join(resolved, '.agents', 'skills');
  if (!fs.existsSync(sourceDir)) {
    throw new Error('Pasta .claude/skills não encontrada para sincronizar.');
  }

  fs.rmSync(mirrorDir, { recursive: true, force: true });
  fs.mkdirSync(mirrorDir, { recursive: true });
  fs.cpSync(sourceDir, mirrorDir, { recursive: true });

  return { ok: true, mode: 'mirror', output: 'Espelhamento .claude/skills → .agents/skills concluído.' };
}

export function openPathInTool(projectPath, targetPath, tool) {
  const safePath = assertAllowedAgentPath(projectPath, targetPath);
  if (!fs.existsSync(safePath)) {
    throw new Error(`Caminho não encontrado: ${safePath}`);
  }

  const folderToOpen = fs.statSync(safePath).isDirectory() ? safePath : path.dirname(safePath);

  if (tool === 'explorer') {
    if (process.platform === 'win32') {
      execFile('explorer.exe', [folderToOpen], { windowsHide: false });
      return { ok: true };
    }
    throw new Error('Abrir no Explorer só é suportado no Windows.');
  }

  if (tool === 'vscode') {
    const cmd = process.platform === 'win32' ? 'code.cmd' : 'code';
    execFile(cmd, [safePath], { windowsHide: true });
    return { ok: true };
  }

  throw new Error(`Ferramenta desconhecida: ${tool}`);
}
