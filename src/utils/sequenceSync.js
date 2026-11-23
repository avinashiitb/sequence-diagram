// Sequence Diagram DSL Parser and Serializer for Live Canvas Editing

export const COLOR_PRESETS = [
  { name: 'Blue', bg: '#eff6ff', border: '#3b82f6', color: '#1e40af' },
  { name: 'Emerald', bg: '#f0fdf4', border: '#22c55e', color: '#166534' },
  { name: 'Amber', bg: '#fffbeb', border: '#f59e0b', color: '#92400e' },
  { name: 'Orange', bg: '#fff7ed', border: '#f97316', color: '#9a3412' },
  { name: 'Purple', bg: '#faf5ff', border: '#a855f7', color: '#6b21a8' },
  { name: 'Pink', bg: '#fdf2f8', border: '#ec4899', color: '#9d174d' },
  { name: 'Slate', bg: '#f8fafc', border: '#64748b', color: '#1e293b' },
  { name: 'Dark', bg: '#1e293b', border: '#475569', color: '#f8fafc' },
];

export const ARROW_OPTIONS = [
  { key: '->', op: '->', label: 'Sync request', desc: 'Synchronous request' },
  { key: '-->', op: '-->', label: 'Async reply', desc: 'Asynchronous response' },
  { key: '->>', op: '->>', label: 'Direct call', desc: 'Direct call' },
  { key: '-->>', op: '-->>', label: 'Dashed reply', desc: 'Reply' },
];

export const PARTICIPANT_KINDS = [
  { key: 'participant', label: 'Participant', letter: 'P', hue: 255, icon: 'ri-computer-line' },
  { key: 'actor', label: 'Actor', letter: 'A', hue: 155, icon: 'ri-user-line' },
  { key: 'database', label: 'Database', letter: 'D', hue: 320, icon: 'ri-database-2-line' },
];

export const SEQUENCE_ADD_ITEMS = [
  ...PARTICIPANT_KINDS,
  { key: 'note', label: 'Note', letter: 'N', hue: 75, icon: 'ri-sticky-note-line' },
];

export const NOTE_PLACEMENTS = [
  { key: 'over', label: 'Over' },
  { key: 'left of', label: 'Left of' },
  { key: 'right of', label: 'Right of' },
];

export function parseBracketStyles(styleString) {
  if (!styleString) return {};
  const styles = {};
  const parts = styleString.split(',');
  parts.forEach((part) => {
    const kv = part.split(':');
    if (kv.length === 2) {
      const k = kv[0].trim().toLowerCase();
      const v = kv[1].trim();
      styles[k] = v;
    }
  });
  return styles;
}

export function formatBracketStyles(styles) {
  if (!styles || typeof styles !== 'object') return '';
  const entries = [];

  if (styles.bg) entries.push(`bg: ${styles.bg}`);
  else if (styles.fill) entries.push(`bg: ${styles.fill}`);

  if (styles.border) entries.push(`border: ${styles.border}`);
  else if (styles.stroke) entries.push(`border: ${styles.stroke}`);

  if (styles.color) entries.push(`color: ${styles.color}`);
  else if (styles.textcolor || styles.textColor) entries.push(`color: ${styles.textcolor || styles.textColor}`);

  if (styles.labelcolor || styles.labelColor) entries.push(`labelcolor: ${styles.labelcolor || styles.labelColor}`);

  if (styles.moving === true || styles.moving === 'true') {
    entries.push('moving: true');
  }

  if (entries.length === 0) return '';
  return ` [${entries.join(', ')}]`;
}

/**
 * Parses Sequence Diagram DSL into structured items with line index mapping.
 */
export function parseSequenceDSL(code) {
  const lines = (code || '').split('\n');
  const participants = [];
  const messages = [];
  const notes = [];
  const activations = [];

  const declRegex = /^(participant|actor|database)\s+([^\s[]+)(?:\s+as\s+([^[]+?))?(?:\s*\[(.*?)\])?$/i;
  const msgRegex = /^([^\s[-]+)\s*(-+>+)\s*([^\s[:]+)\s*:\s*([^[]+?)(?:\s*\[(.*?)\])?$/;
  const noteRegex = /^note\s+(left of|right of|over)\s+([^\s[:]+)\s*:\s*([^[]+?)(?:\s*\[(.*?)\])?$/i;
  const actRegex = /^(activate|deactivate)\s+([^\s[]+)(?:\s*\[(.*?)\])?$/i;

  lines.forEach((rawLine, lineIndex) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('#') || line.startsWith('%%')) return;
    if (line.toLowerCase().replace(/\s/g, '') === 'sequencediagram') return;
    if (line.toLowerCase().startsWith('title:')) return;

    const declMatch = line.match(declRegex);
    if (declMatch) {
      const kind = declMatch[1].toLowerCase();
      const alias = declMatch[2].trim();
      const label = declMatch[3] ? declMatch[3].trim() : alias;
      const styles = parseBracketStyles(declMatch[4]);

      participants.push({
        type: 'participant',
        kind,
        alias,
        label,
        styles,
        lineIndex,
        raw: rawLine,
      });
      return;
    }

    const noteMatch = line.match(noteRegex);
    if (noteMatch) {
      const placement = noteMatch[1].toLowerCase();
      const target = noteMatch[2].trim();
      const text = noteMatch[3].trim();
      const styles = parseBracketStyles(noteMatch[4]);

      notes.push({
        type: 'note',
        placement,
        target,
        text,
        styles,
        lineIndex,
        raw: rawLine,
      });
      return;
    }

    const msgMatch = line.match(msgRegex);
    if (msgMatch) {
      const from = msgMatch[1].trim();
      const arrow = msgMatch[2].trim();
      const to = msgMatch[3].trim();
      const text = msgMatch[4].trim();
      const styles = parseBracketStyles(msgMatch[5]);

      messages.push({
        type: 'message',
        from,
        arrow,
        to,
        text,
        styles,
        lineIndex,
        raw: rawLine,
      });
      return;
    }

    const actMatch = line.match(actRegex);
    if (actMatch) {
      const action = actMatch[1].toLowerCase();
      const target = actMatch[2].trim();
      const styles = parseBracketStyles(actMatch[3]);

      activations.push({
        type: 'activation',
        action,
        target,
        styles,
        lineIndex,
        raw: rawLine,
      });
    }
  });

  return { participants, messages, notes, activations, totalLines: lines.length };
}

/**
 * Adds a new participant/actor/database to Sequence DSL code.
 */
export function addParticipantToCode(code, kind = 'participant') {
  const parsed = parseSequenceDSL(code);
  const existing = parsed.participants;
  const baseAlias = kind === 'actor' ? 'User' : kind === 'database' ? 'DB' : 'Service';
  let idx = existing.length + 1;
  const takenAliases = new Set(existing.map((p) => p.alias.toLowerCase()));
  let alias = takenAliases.has(baseAlias.toLowerCase()) ? `${baseAlias}${idx}` : baseAlias;
  while (takenAliases.has(alias.toLowerCase())) {
    idx += 1;
    alias = `${baseAlias}${idx}`;
  }

  const label =
    kind === 'actor'
      ? `Actor ${idx}`
      : kind === 'database'
      ? `Database ${idx}`
      : `${alias}`;

  const styles =
    kind === 'actor'
      ? { bg: '#eff6ff', border: '#3b82f6', color: '#1e40af' }
      : kind === 'database'
      ? { bg: '#fdf2f8', border: '#ec4899', color: '#9d174d' }
      : { bg: '#f0fdf4', border: '#22c55e', color: '#166534' };

  const declLine = `${kind} ${alias} as ${label}${formatBracketStyles(styles)}`;
  const lines = (code || '').split('\n');

  let insertAt = 0;
  if (existing.length > 0) {
    insertAt = existing[existing.length - 1].lineIndex + 1;
  } else {
    const headerIdx = lines.findIndex(
      (l) => l.trim().toLowerCase() === 'sequencediagram' || l.trim().toLowerCase().startsWith('title:')
    );
    insertAt = headerIdx !== -1 ? headerIdx + 1 : 0;
  }

  lines.splice(insertAt, 0, declLine);
  return {
    code: lines.join('\n'),
    participant: { type: 'participant', kind, alias, label, styles, index: existing.length },
  };
}

/**
 * Adds a new note to Sequence DSL code.
 */
export function addNoteToCode(code, { placement = 'over', target, text = 'Note description' } = {}) {
  const parsed = parseSequenceDSL(code);
  const resolvedTarget = target || parsed.participants[0]?.alias || 'Service';
  const styles = { bg: '#fef9c3', border: '#eab308', color: '#713f12' };
  const lines = (code || '').split('\n');
  while (lines.length > 1 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  lines.push(`note ${placement} ${resolvedTarget}: ${text}${formatBracketStyles(styles)}`);
  return {
    code: lines.join('\n') + '\n',
    note: {
      type: 'note',
      placement,
      target: resolvedTarget,
      text,
      styles,
      index: parsed.notes.length,
    },
  };
}

/**
 * Adds a message between two participants.
 */
export function addMessageToCode(code, { from, to, arrow = '->', text = 'Request', styles = null }) {
  const parsed = parseSequenceDSL(code);
  const lines = (code || '').split('\n');
  while (lines.length > 1 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  const styleStr = styles ? formatBracketStyles(styles) : '';
  lines.push(`${from} ${arrow} ${to}: ${text}${styleStr}`);
  return {
    code: lines.join('\n') + '\n',
    message: {
      type: 'message',
      from,
      arrow,
      to,
      text,
      styles: styles || {},
      index: parsed.messages.length,
    },
  };
}

export function updateParticipantInCode(code, oldAlias, patch) {
  const lines = (code || '').split('\n');
  const parsed = parseSequenceDSL(code);
  const p = parsed.participants.find((item) => item.alias.toLowerCase() === oldAlias.toLowerCase());
  if (!p) return code;

  const newAlias =
    (patch.alias !== undefined ? patch.alias.trim().replace(/\s+/g, '_') : p.alias) || p.alias;
  const newKind = patch.kind || p.kind || 'participant';
  const newLabel = patch.label !== undefined ? patch.label.trim() : p.label;
  const newStyles = patch.styles ? { ...p.styles, ...patch.styles } : p.styles;

  let decl = `${newKind} ${newAlias}`;
  if (newLabel && newLabel !== newAlias) {
    decl += ` as ${newLabel}`;
  }
  const styleStr = formatBracketStyles(newStyles);
  if (styleStr) decl += styleStr;

  lines[p.lineIndex] = decl;

  if (newAlias !== oldAlias) {
    const aliasRegex = new RegExp(`\\b${escapeRegExp(oldAlias)}\\b`, 'g');
    parsed.messages.forEach((m) => {
      if (m.from === oldAlias || m.to === oldAlias) {
        lines[m.lineIndex] = lines[m.lineIndex].replace(aliasRegex, newAlias);
      }
    });
    parsed.notes.forEach((n) => {
      if (n.target === oldAlias) {
        lines[n.lineIndex] = lines[n.lineIndex].replace(aliasRegex, newAlias);
      }
    });
    parsed.activations.forEach((a) => {
      if (a.target === oldAlias) {
        lines[a.lineIndex] = lines[a.lineIndex].replace(aliasRegex, newAlias);
      }
    });
  }

  return lines.join('\n');
}

export function deleteParticipantFromCode(code, alias) {
  const lines = (code || '').split('\n');
  const parsed = parseSequenceDSL(code);
  const p = parsed.participants.find((item) => item.alias.toLowerCase() === alias.toLowerCase());
  if (!p) return code;

  lines.splice(p.lineIndex, 1);
  return lines.join('\n');
}

export function updateMessageInCode(code, messageIndex, patch) {
  const lines = (code || '').split('\n');
  const parsed = parseSequenceDSL(code);
  const msg = parsed.messages[messageIndex];
  if (!msg) return code;

  const from = patch.from !== undefined ? patch.from : msg.from;
  const to = patch.to !== undefined ? patch.to : msg.to;
  const arrow = patch.arrow !== undefined ? patch.arrow : msg.arrow;
  const text = patch.text !== undefined ? patch.text : msg.text;
  const styles = patch.styles ? { ...msg.styles, ...patch.styles } : msg.styles;

  let newLine = `${from} ${arrow} ${to}: ${text}`;
  const styleStr = formatBracketStyles(styles);
  if (styleStr) newLine += styleStr;

  lines[msg.lineIndex] = newLine;
  return lines.join('\n');
}

export function deleteMessageFromCode(code, messageIndex) {
  const lines = (code || '').split('\n');
  const parsed = parseSequenceDSL(code);
  const msg = parsed.messages[messageIndex];
  if (!msg) return code;

  lines.splice(msg.lineIndex, 1);
  return lines.join('\n');
}

export function updateNoteInCode(code, noteIndex, patch) {
  const lines = (code || '').split('\n');
  const parsed = parseSequenceDSL(code);
  const note = parsed.notes[noteIndex];
  if (!note) return code;

  const placement = patch.placement !== undefined ? patch.placement : note.placement;
  const target = patch.target !== undefined ? patch.target : note.target;
  const text = patch.text !== undefined ? patch.text : note.text;
  const styles = patch.styles ? { ...note.styles, ...patch.styles } : note.styles;

  let newLine = `note ${placement} ${target}: ${text}`;
  const styleStr = formatBracketStyles(styles);
  if (styleStr) newLine += styleStr;

  lines[note.lineIndex] = newLine;
  return lines.join('\n');
}

export function deleteNoteFromCode(code, noteIndex) {
  const lines = (code || '').split('\n');
  const parsed = parseSequenceDSL(code);
  const note = parsed.notes[noteIndex];
  if (!note) return code;

  lines.splice(note.lineIndex, 1);
  return lines.join('\n');
}

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Syntax tokenizer for Sequence DSL lines (matching ClassCodeEditor token categories).
 */
export function tokenizeSequenceLine(line) {
  if (/^\s*(%%|\/\/|#)/.test(line)) return [{ k: 'comment', t: line }];
  if (/^\s*title:/i.test(line)) {
    const idx = line.indexOf(':');
    return [
      { k: 'keyword', t: line.slice(0, idx + 1) },
      { k: 'string', t: line.slice(idx + 1) },
    ];
  }
  const tokens = [];
  const rx = /(\[[^\]]*\]|\b(?:sequenceDiagram|participant|actor|database|activate|deactivate|note|over|left of|right of|as|alt|else|opt|loop|par|and|end)\b|-->>|->>|-->|->|:)/gi;
  let last = 0;
  let m;
  let afterColon = false;
  while ((m = rx.exec(line)) !== null) {
    if (m.index > last) {
      const seg = line.slice(last, m.index);
      tokens.push({ k: afterColon ? 'string' : 'className', t: seg });
    }
    const v = m[0];
    if (v.startsWith('[')) tokens.push({ k: 'annotation', t: v });
    else if (v === ':') {
      tokens.push({ k: 'brace', t: v });
      afterColon = true;
    } else if (/^(-->>|->>|-->|->)$/.test(v)) tokens.push({ k: 'operator', t: v });
    else tokens.push({ k: 'keyword', t: v });
    last = m.index + v.length;
  }
  if (last < line.length) {
    const tail = line.slice(last);
    tokens.push({ k: afterColon ? 'string' : 'plain', t: tail });
  }
  return tokens.length ? tokens : [{ k: 'plain', t: line }];
}

export const SEQUENCE_TEMPLATES = [
  {
    id: 'auth',
    title: 'Authentication & Query Flow',
    badge: 'AUTH',
    desc: 'User login, gateway authentication, database lookup, and conditional success/failure branches.',
    code: `title: Authentication & Query Flow

actor User [bg: #eff6ff, border: #3b82f6, color: #1e40af]
participant App as Web App [bg: #fcf7f2, border: #f97316, color: #9a3412]
participant API as Gateway Service [bg: #f0fdf4, border: #22c55e, color: #166534]
database DB as Primary Database [bg: #fdf2f8, border: #ec4899, color: #9d174d]

User -> App: Enter username & password
App -> API: POST /auth/login (user, pass) [color: #2f6bd6, moving: true]
activate API [bg: #22c55e, border: #166534]

note over API: Validate credentials\\nand hash passwords [bg: #fef9c3, border: #eab308, color: #713f12]

API -> DB: Query user profile record [color: #22c55e, moving: true]
activate DB [bg: #ec4899, border: #9d174d]
DB --> API: Return user profile data [color: #64748b, moving: true]
deactivate DB

API -> API: Verify security hash [moving: true]

alt Success
  API --> App: 200 OK (JWT Access Token) [color: #22c55e, moving: true]
else Failure
  API --> App: 401 Unauthorized [color: #ef4444, moving: true]
end

deactivate API
App --> User: Render dashboard interface [color: #2f6bd6, moving: true]`,
  },
];
