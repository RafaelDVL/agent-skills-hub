/**
 * Zero-dependency YAML frontmatter parser, validator and serializer for SKILL.md,
 * rules and agent markdown files.
 */

function stripQuotes(val) {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/''/g, "'");
  }
  return trimmed;
}

export function parseFrontmatter(rawContent) {
  const normalized = String(rawContent || '').replace(/^\uFEFF/, '');
  const lines = normalized.split(/\r?\n/);

  if (lines.length === 0 || lines[0].trim() !== '---') {
    return {
      hasFrontmatter: false,
      malformed: false,
      data: {},
      body: normalized,
      rawFrontmatter: '',
    };
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---' || lines[i].trim() === '...') {
      endIdx = i;
      break;
    }
  }

  if (endIdx === -1) {
    return {
      hasFrontmatter: true,
      malformed: true,
      data: {},
      body: normalized,
      rawFrontmatter: lines.slice(1).join('\n'),
    };
  }

  const fmLines = lines.slice(1, endIdx);
  const data = {};
  let i = 0;

  while (i < fmLines.length) {
    const line = fmLines[i];
    if (!line.trim() || line.trim().startsWith('#')) {
      i++;
      continue;
    }

    const match = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!match) {
      i++;
      continue;
    }

    const key = match[1];
    const rest = match[2].trim();

    // Multiline block scalar (| or > or |- or >-)
    if (/^[|>][+-]?$/.test(rest)) {
      const folded = rest.startsWith('>');
      const blockLines = [];
      i++;
      while (i < fmLines.length && (/^\s+/.test(fmLines[i]) || fmLines[i].trim() === '')) {
        blockLines.push(fmLines[i].replace(/^\s{2}/, ''));
        i++;
      }
      data[key] = (folded ? blockLines.join(' ').replace(/\s+/g, ' ') : blockLines.join('\n')).trim();
      continue;
    }

    // YAML list below key
    if (rest === '') {
      const arr = [];
      let j = i + 1;
      while (j < fmLines.length && /^\s*-\s+/.test(fmLines[j])) {
        arr.push(stripQuotes(fmLines[j].replace(/^\s*-\s+/, '')));
        j++;
      }
      if (arr.length > 0) {
        data[key] = arr;
        i = j;
        continue;
      }
      data[key] = '';
      i++;
      continue;
    }

    // Inline array [a, b]
    if (rest.startsWith('[') && rest.endsWith(']')) {
      const inner = rest.slice(1, -1).trim();
      data[key] = inner ? inner.split(',').map((item) => stripQuotes(item)) : [];
      i++;
      continue;
    }

    data[key] = stripQuotes(rest);
    i++;
  }

  return {
    hasFrontmatter: true,
    malformed: false,
    data,
    body: lines.slice(endIdx + 1).join('\n').replace(/^\n+/, ''),
    rawFrontmatter: fmLines.join('\n'),
  };
}

export function validateDocument({ kind, folderName, parsed }) {
  const issues = [];

  if (parsed.malformed) {
    issues.push({
      severity: 'error',
      code: 'malformed-frontmatter',
      message: 'Bloco de frontmatter YAML aberto com "---" mas não fechado.',
    });
    return issues;
  }

  if (kind === 'skill') {
    if (!parsed.hasFrontmatter) {
      issues.push({
        severity: 'error',
        code: 'missing-frontmatter',
        message: 'SKILL.md sem cabeçalho YAML frontmatter (impede carregamento em IDEs e agentes).',
      });
    } else {
      if (!parsed.data.name || !String(parsed.data.name).trim()) {
        issues.push({
          severity: 'error',
          code: 'missing-name',
          message: 'Campo obrigatório "name" ausente no frontmatter.',
        });
      } else if (folderName && String(parsed.data.name).trim() !== folderName) {
        issues.push({
          severity: 'warn',
          code: 'name-folder-mismatch',
          message: `Nome no frontmatter ("${parsed.data.name}") difere da pasta ("${folderName}").`,
        });
      }

      if (!parsed.data.description || !String(parsed.data.description).trim()) {
        issues.push({
          severity: 'error',
          code: 'missing-description',
          message: 'Campo obrigatório "description" ausente no frontmatter.',
        });
      }
    }
  }

  if (kind === 'agent' && !parsed.hasFrontmatter) {
    issues.push({
      severity: 'warn',
      code: 'agent-no-frontmatter',
      message: 'Definição de agente sem frontmatter YAML (name/description recomendados).',
    });
  }

  return issues;
}

export function buildMarkdownWithFrontmatter(fields, body) {
  const yamlLines = ['---'];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      yamlLines.push(`${key}:`);
      for (const item of value) {
        yamlLines.push(`  - ${JSON.stringify(String(item))}`);
      }
      continue;
    }
    const str = String(value);
    if (str.includes('\n')) {
      yamlLines.push(`${key}: |`);
      for (const l of str.split(/\r?\n/)) {
        yamlLines.push(`  ${l}`);
      }
    } else if (/[:#'"{}[\],&*?|>!%@`]/.test(str) || str.startsWith(' ') || str.endsWith(' ')) {
      yamlLines.push(`${key}: '${str.replace(/'/g, "''")}'`);
    } else {
      yamlLines.push(`${key}: ${str}`);
    }
  }
  yamlLines.push('---');
  return `${yamlLines.join('\n')}\n\n${String(body || '').trimStart()}`;
}
