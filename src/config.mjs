import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CONFIG_DIR = path.join(os.homedir(), '.agent-skills-hub');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

export function normalizeProjectPath(inputPath) {
  return path.resolve(String(inputPath || '').trim());
}

export function isValidDirectory(dirPath) {
  if (!dirPath) return false;
  try {
    const resolved = normalizeProjectPath(dirPath);
    return fs.existsSync(resolved) && fs.statSync(resolved).isDirectory();
  } catch {
    return false;
  }
}

export function hasAgentFiles(dirPath) {
  const markers = [
    '.claude',
    '.agents',
    '.agent',
    '.codex',
    '.cursor',
    'AGENTS.md',
    'CLAUDE.md',
    'GEMINI.md',
    '.cursorrules',
  ];
  return markers.some((m) => fs.existsSync(path.join(dirPath, m)));
}

export function discoverProjects() {
  const home = os.homedir();
  const roots = [
    path.join(home, 'Documents'),
    path.join(home, 'Documents', 'Projetos'),
    path.join(home, 'Projects'),
    path.join(home, 'projects'),
    path.join(home, 'repos'),
    path.join(home, 'dev'),
    path.join(home, 'code'),
    path.join(home, 'workspace'),
  ];

  const found = [];
  const seen = new Set();

  for (const base of roots) {
    if (!isValidDirectory(base)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const full = path.join(base, entry.name);
      const isRepo = fs.existsSync(path.join(full, '.git'));
      const hasAgents = hasAgentFiles(full);
      if (isRepo || hasAgents) {
        const key = full.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          found.push({ name: entry.name, path: full, hasAgents });
        }
      }
    }
  }

  return found.sort((a, b) => {
    if (a.hasAgents !== b.hasAgents) return Number(b.hasAgents) - Number(a.hasAgents);
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

export function loadConfig(initialProjectPath = null) {
  let config = { projects: [], activeProject: null };

  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (Array.isArray(parsed.projects)) {
        config.projects = parsed.projects
          .filter((p) => p && typeof p.path === 'string')
          .map((p) => ({
            path: normalizeProjectPath(p.path),
            name: p.name || path.basename(normalizeProjectPath(p.path)),
          }));
      }
      if (typeof parsed.activeProject === 'string') {
        config.activeProject = normalizeProjectPath(parsed.activeProject);
      }
    } catch {
      // ignore corrupted config
    }
  }

  const seen = new Set();
  config.projects = config.projects.filter((p) => {
    const key = p.path.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (initialProjectPath && isValidDirectory(initialProjectPath)) {
    const norm = normalizeProjectPath(initialProjectPath);
    if (!seen.has(norm.toLowerCase())) {
      config.projects.unshift({ path: norm, name: path.basename(norm) });
      seen.add(norm.toLowerCase());
    }
    config.activeProject = norm;
  }

  if (config.projects.length === 0) {
    if (isValidDirectory(process.cwd()) && hasAgentFiles(process.cwd())) {
      const norm = normalizeProjectPath(process.cwd());
      config.projects.push({ path: norm, name: path.basename(norm) });
      config.activeProject = norm;
    } else {
      const discovered = discoverProjects().filter((d) => d.hasAgents);
      if (discovered.length > 0) {
        const first = discovered[0];
        config.projects.push({ path: first.path, name: first.name });
        config.activeProject = first.path;
      }
    }
  }

  if (!config.activeProject && config.projects.length > 0) {
    config.activeProject = config.projects[0].path;
  }

  saveConfig(config);
  return config;
}

export function saveConfig(config) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

export function addProject(projectPath) {
  const norm = normalizeProjectPath(projectPath);
  if (!isValidDirectory(norm)) {
    throw new Error(`Diretório não encontrado: ${norm}`);
  }
  const config = loadConfig();
  if (!config.projects.some((p) => p.path.toLowerCase() === norm.toLowerCase())) {
    config.projects.push({ path: norm, name: path.basename(norm) });
  }
  config.activeProject = norm;
  saveConfig(config);
  return config;
}

export function removeProject(projectPath) {
  const norm = normalizeProjectPath(projectPath);
  const config = loadConfig();
  config.projects = config.projects.filter((p) => p.path.toLowerCase() !== norm.toLowerCase());
  if (config.activeProject && config.activeProject.toLowerCase() === norm.toLowerCase()) {
    config.activeProject = config.projects[0]?.path || null;
  }
  saveConfig(config);
  return config;
}

export function setActiveProject(projectPath) {
  const norm = normalizeProjectPath(projectPath);
  const config = loadConfig();
  if (!config.projects.some((p) => p.path.toLowerCase() === norm.toLowerCase())) {
    return addProject(norm);
  }
  config.activeProject = norm;
  saveConfig(config);
  return config;
}
