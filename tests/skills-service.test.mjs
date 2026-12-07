import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildMarkdownWithFrontmatter, parseFrontmatter, validateDocument } from '../src/frontmatter.mjs';
import {
  assertAllowedAgentPath,
  createDocument,
  deleteDocument,
  inspectWorkspace,
  readDocument,
  syncProjectSkills,
  updateDocument,
} from '../src/skills-service.mjs';

function createFixtureProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ash-test-'));

  // 1. Synced skill in .claude/skills and .agents/skills
  const syncedContent = buildMarkdownWithFrontmatter(
    { name: 'api-patterns', description: 'Guidelines for REST API endpoints.' },
    '# API Patterns\n\nUse consistent status codes.\n'
  );
  fs.mkdirSync(path.join(root, '.claude', 'skills', 'api-patterns', 'references'), { recursive: true });
  fs.writeFileSync(path.join(root, '.claude', 'skills', 'api-patterns', 'SKILL.md'), syncedContent, 'utf8');
  fs.writeFileSync(path.join(root, '.claude', 'skills', 'api-patterns', 'references', 'errors.md'), '# Errors\n', 'utf8');

  fs.mkdirSync(path.join(root, '.agents', 'skills', 'api-patterns'), { recursive: true });
  fs.writeFileSync(path.join(root, '.agents', 'skills', 'api-patterns', 'SKILL.md'), syncedContent, 'utf8');

  // 2. Out-of-sync skill
  fs.mkdirSync(path.join(root, '.claude', 'skills', 'ui-forms'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.claude', 'skills', 'ui-forms', 'SKILL.md'),
    buildMarkdownWithFrontmatter({ name: 'ui-forms', description: 'Updated v2 form rules' }, '# Forms v2\n'),
    'utf8'
  );
  fs.mkdirSync(path.join(root, '.agents', 'skills', 'ui-forms'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.agents', 'skills', 'ui-forms', 'SKILL.md'),
    buildMarkdownWithFrontmatter({ name: 'ui-forms', description: 'Old v1 form rules' }, '# Forms v1\n'),
    'utf8'
  );

  // 3. Broken legacy skill missing frontmatter
  fs.mkdirSync(path.join(root, '.agent', 'skills', 'legacy-broken'), { recursive: true });
  fs.writeFileSync(path.join(root, '.agent', 'skills', 'legacy-broken', 'SKILL.md'), '# Missing YAML\n', 'utf8');

  // 4. Rule, Agent and Root instruction
  fs.mkdirSync(path.join(root, '.agent', 'rules'), { recursive: true });
  fs.writeFileSync(path.join(root, '.agent', 'rules', '10-core.md'), '---\ntrigger: always_on\n---\n\n# Core Rules\n', 'utf8');

  fs.mkdirSync(path.join(root, '.claude', 'agents'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.claude', 'agents', 'reviewer.md'),
    buildMarkdownWithFrontmatter({ name: 'reviewer', description: 'Reviews pull requests.' }, '# Reviewer\n'),
    'utf8'
  );

  fs.writeFileSync(path.join(root, 'AGENTS.md'), '# Project Instructions\n\nFollow clean code.\n', 'utf8');

  return root;
}

test('frontmatter parser and validator handle valid, multiline and missing frontmatter', () => {
  const parsed = parseFrontmatter('---\nname: demo-skill\ndescription: |\n  Line 1\n  Line 2\n---\n\n# Body\n');
  assert.equal(parsed.hasFrontmatter, true);
  assert.equal(parsed.data.name, 'demo-skill');
  assert.equal(parsed.data.description, 'Line 1\nLine 2');
  assert.equal(validateDocument({ kind: 'skill', folderName: 'demo-skill', parsed }).length, 0);

  const missing = parseFrontmatter('# Just Markdown');
  const issues = validateDocument({ kind: 'skill', folderName: 'broken', parsed: missing });
  assert.equal(issues.some((i) => i.code === 'missing-frontmatter'), true);
});

test('inspectWorkspace merges mirrors, detects drift, missing frontmatter and extra files', (t) => {
  const root = createFixtureProject();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const ws = inspectWorkspace(root);
  assert.equal(ws.canSync, true);
  assert.equal(ws.summary.skills, 3);
  assert.equal(ws.summary.rules, 1);
  assert.equal(ws.summary.agents, 1);
  assert.equal(ws.summary.root, 1);
  assert.equal(ws.summary.outOfSync, 1);
  assert.equal(ws.summary.errors, 1);

  const bySlug = new Map(ws.items.map((i) => [i.slug, i]));
  assert.equal(bySlug.get('api-patterns').syncStatus, 'synced');
  assert.equal(bySlug.get('api-patterns').extraFilesCount, 1);
  assert.equal(bySlug.get('ui-forms').syncStatus, 'out-of-sync');
  assert.equal(bySlug.get('legacy-broken').syncStatus, 'legacy-only');
  assert.equal(bySlug.get('legacy-broken').issues.some((i) => i.code === 'missing-frontmatter'), true);
});

test('CRUD lifecycle, syncProjectSkills and path-traversal security', async (t) => {
  const root = createFixtureProject();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  // Path traversal / arbitrary file outside agent roots must be blocked
  assert.throws(() => assertAllowedAgentPath(root, path.join(root, 'package.json')), /bloqueado/i);

  // Create new skill
  const created = createDocument(root, {
    kind: 'skill',
    ecosystem: 'claude',
    slug: 'testing-guide',
    description: 'How to write reliable tests.',
    body: '# Testing Guide\n',
  });
  assert.equal(created.frontmatter.name, 'testing-guide');
  assert.equal(created.issues.length, 0);

  // Update skill
  const updated = updateDocument(root, {
    filePath: created.filePath,
    content: `${created.raw}\n## Extra\n- Check edge cases\n`,
  });
  assert.match(updated.body, /Check edge cases/);

  // Sync should mirror .claude/skills -> .agents/skills and resolve drift
  const syncRes = await syncProjectSkills(root);
  assert.equal(syncRes.ok, true);
  const afterSync = inspectWorkspace(root);
  assert.equal(afterSync.summary.outOfSync, 0);

  // Delete skill folder
  const delRes = deleteDocument(root, { filePath: created.filePath, deleteParentFolder: true });
  assert.equal(delRes.ok, true);
  assert.throws(() => readDocument(root, created.filePath), /não encontrado/i);
});

test('HTTP server serves health and blocks mutating requests without security header', async (t) => {
  const { startServer } = await import('../src/server.mjs');
  const started = await startServer({ port: 0 });
  t.after(() => started.server.close());

  const health = await (await fetch(`${started.url}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.name, 'agent-skills-hub');

  const blocked = await fetch(`${started.url}/api/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filePath: 'AGENTS.md' }),
  });
  assert.equal(blocked.status, 403);
});

test('inspectWorkspace detects unified single-folder setup via .agents/skills.json', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ash-unified-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  fs.mkdirSync(path.join(root, '.claude', 'skills', 'clean-api'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.claude', 'skills', 'clean-api', 'SKILL.md'),
    buildMarkdownWithFrontmatter({ name: 'clean-api', description: 'Unified skill test' }, '# Clean API\n'),
    'utf8'
  );
  fs.mkdirSync(path.join(root, '.agents'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.agents', 'skills.json'),
    JSON.stringify({ entries: [{ path: '.claude/skills' }] }, null, 2),
    'utf8'
  );

  const ws = inspectWorkspace(root);
  assert.equal(ws.unifiedViaManifest, true);
  assert.equal(ws.canSync, false);
  assert.equal(ws.summary.outOfSync, 0);
  assert.equal(ws.items[0].syncStatus, 'unified');
});
