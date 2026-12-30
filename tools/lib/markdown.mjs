export function stripHtmlComments(text) {
  return String(text || '').replace(/<!--[\s\S]*?-->/g, '');
}

export function stripInlineCode(value) {
  const trimmed = String(value ?? '').trim();
  if (trimmed.startsWith('`') && trimmed.endsWith('`') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function isPlaceholder(value) {
  const cleaned = stripInlineCode(value);
  if (!cleaned) return true;
  if (/<TODO\b[^>]*>/i.test(cleaned)) return true;
  if (/^<.*>$/.test(cleaned)) return true;
  if (/^(TBD|TODO|\?+)$/i.test(cleaned)) return true;
  return false;
}

export function findPlaceholders(markdown) {
  const cleaned = stripHtmlComments(markdown);
  const matches = cleaned.match(/<TODO\b[^>]*>/gi) || [];
  return {
    count: matches.length,
    samples: matches.slice(0, 5),
  };
}

export function parseHeadingTitle(markdown) {
  const cleaned = stripHtmlComments(markdown);
  const match = cleaned.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : '';
}

export function parseBulletFields(markdown) {
  const cleaned = stripHtmlComments(markdown);
  const map = new Map();
  for (const line of cleaned.split(/\r?\n/)) {
    const match = line.match(/^\s*-\s+([^:：]+?)\s*[:：]\s*(.*)$/);
    if (!match) continue;
    const rawKey = match[1].replace(/\*\*/g, '').trim();
    const rawValue = stripInlineCode(match[2]);
    const normalized = rawKey.toLowerCase();
    if (!map.has(normalized)) {
      map.set(normalized, rawValue);
    }
  }
  return map;
}

export function getField(fieldsMap, key, fallback = '') {
  if (!fieldsMap) return fallback;
  const val = fieldsMap.get(key.toLowerCase());
  return val !== undefined ? val : fallback;
}

export function getFieldAny(fieldsMap, keys, fallback = '') {
  if (!fieldsMap) return fallback;
  for (const key of keys) {
    const val = fieldsMap.get(key.toLowerCase());
    if (val !== undefined) return val;
  }
  return fallback;
}

export function extractSection(markdown, headingPattern) {
  const cleaned = stripHtmlComments(markdown);
  const lines = cleaned.split(/\r?\n/);
  const regex =
    headingPattern instanceof RegExp
      ? headingPattern
      : new RegExp(`^##\\s+${escapeRegExp(headingPattern)}\\s*$`, 'i');

  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i]) && regex.test(lines[i].trim())) {
      startIdx = i + 1;
      break;
    }
  }
  if (startIdx === -1) return '';

  const collected = [];
  for (let i = startIdx; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    collected.push(lines[i]);
  }
  return collected.join('\n').trim();
}

export function parseMarkdownTable(sectionText) {
  const cleaned = stripHtmlComments(sectionText);
  const lines = cleaned.split(/\r?\n/).map((l) => l.trim());

  let headerIdx = -1;
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].startsWith('|') && isSeparatorRow(lines[i + 1])) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const headers = splitTableRow(lines[headerIdx]);
  const rows = [];

  for (let i = headerIdx + 2; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('|')) break;
    if (isSeparatorRow(line)) continue;
    const cells = splitTableRow(line);
    if (cells.every((c) => c === '')) continue;

    const row = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      const value = stripInlineCode(cells[c] ?? '');
      row[key] = value;
      row[key.toLowerCase()] = value;
    }
    rows.push(row);
  }

  return rows;
}

function isSeparatorRow(line) {
  if (!line || !line.startsWith('|')) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function renderTemplate(template, variables) {
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) => {
    return Object.prototype.hasOwnProperty.call(variables, key) ? String(variables[key]) : match;
  });
}
