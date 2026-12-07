import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addProject, discoverProjects, loadConfig, removeProject, setActiveProject } from './config.mjs';
import {
  createDocument,
  deleteDocument,
  inspectWorkspace,
  openPathInTool,
  readDocument,
  syncProjectSkills,
  updateDocument,
} from './skills-service.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 5 * 1024 * 1024) {
      throw new Error('Payload muito grande.');
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function assertLocalMutationHeader(req) {
  if (req.headers['x-requested-with'] !== 'agent-skills-hub') {
    const err = new Error('Requisição bloqueada: cabeçalho de segurança ausente.');
    err.statusCode = 403;
    throw err;
  }
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(PUBLIC_DIR, `.${safePath}`);
  if (!resolved.startsWith(PUBLIC_DIR) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(resolved).pipe(res);
}

export function createAppServer({ initialProject = null } = {}) {
  loadConfig(initialProject);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      const { pathname } = url;

      if (!pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { error: 'Método não permitido.' });
          return;
        }
        serveStatic(req, res, pathname);
        return;
      }

      if (pathname === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, name: 'agent-skills-hub' });
        return;
      }

      if (pathname === '/api/projects' && req.method === 'GET') {
        const config = loadConfig();
        sendJson(res, 200, { ...config, discovered: discoverProjects() });
        return;
      }

      if (pathname === '/api/projects' && req.method === 'POST') {
        assertLocalMutationHeader(req);
        const body = await readJsonBody(req);
        sendJson(res, 200, addProject(body.path));
        return;
      }

      if (pathname === '/api/projects/active' && req.method === 'POST') {
        assertLocalMutationHeader(req);
        const body = await readJsonBody(req);
        sendJson(res, 200, setActiveProject(body.path));
        return;
      }

      if (pathname === '/api/projects' && req.method === 'DELETE') {
        assertLocalMutationHeader(req);
        const body = await readJsonBody(req);
        sendJson(res, 200, removeProject(body.path));
        return;
      }

      if (pathname === '/api/inspect' && req.method === 'GET') {
        const config = loadConfig();
        const projectPath = url.searchParams.get('project') || config.activeProject;
        const includeGlobal = url.searchParams.get('global') === 'true';
        sendJson(res, 200, inspectWorkspace(projectPath, { includeGlobal }));
        return;
      }

      if (pathname === '/api/read' && req.method === 'GET') {
        const config = loadConfig();
        const projectPath = url.searchParams.get('project') || config.activeProject;
        const filePath = url.searchParams.get('file');
        sendJson(res, 200, readDocument(projectPath, filePath));
        return;
      }

      if (pathname === '/api/create' && req.method === 'POST') {
        assertLocalMutationHeader(req);
        const body = await readJsonBody(req);
        const config = loadConfig();
        const projectPath = body.project || config.activeProject;
        sendJson(res, 200, createDocument(projectPath, body));
        return;
      }

      if (pathname === '/api/update' && req.method === 'POST') {
        assertLocalMutationHeader(req);
        const body = await readJsonBody(req);
        const config = loadConfig();
        const projectPath = body.project || config.activeProject;
        sendJson(res, 200, updateDocument(projectPath, body));
        return;
      }

      if (pathname === '/api/delete' && req.method === 'POST') {
        assertLocalMutationHeader(req);
        const body = await readJsonBody(req);
        const config = loadConfig();
        const projectPath = body.project || config.activeProject;
        sendJson(res, 200, deleteDocument(projectPath, body));
        return;
      }

      if (pathname === '/api/sync' && req.method === 'POST') {
        assertLocalMutationHeader(req);
        const body = await readJsonBody(req);
        const config = loadConfig();
        const projectPath = body.project || config.activeProject;
        sendJson(res, 200, await syncProjectSkills(projectPath));
        return;
      }

      if (pathname === '/api/open' && req.method === 'POST') {
        assertLocalMutationHeader(req);
        const body = await readJsonBody(req);
        const config = loadConfig();
        const projectPath = body.project || config.activeProject;
        sendJson(res, 200, openPathInTool(projectPath, body.path, body.tool));
        return;
      }

      sendJson(res, 404, { error: `Rota não encontrada: ${pathname}` });
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message || 'Erro interno.' });
    }
  });
}

export function startServer({ port = 4322, initialProject = null } = {}) {
  const server = createAppServer({ initialProject });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, port: address.port, url: `http://127.0.0.1:${address.port}` });
    });
  });
}
