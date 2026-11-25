// Flowchart DSL Parser, Serializer, and Edge-Connection Helpers for Live Canvas Editing

export const FLOW_SHAPES = [
  { key: 'rect', label: 'Step', fullLabel: 'Step (Process)', letter: 'S', hue: 255, open: '[', close: ']', desc: 'Rectangle process step' },
  { key: 'diamond', label: 'Decision', fullLabel: 'Decision', letter: '◇', hue: 65, open: '{', close: '}', desc: 'Diamond conditional choice' },
  { key: 'stadium', label: 'Start / End', fullLabel: 'Start / End', letter: '○', hue: 155, open: '([', close: '])', desc: 'Rounded terminal' },
  { key: 'cylinder', label: 'Database', fullLabel: 'Database', letter: 'D', hue: 320, open: '[(', close: ')]', desc: 'Cylinder data storage' },
  { key: 'subroutine', label: 'Subprocess', fullLabel: 'Subprocess', letter: '⊞', hue: 290, open: '[[', close: ']]', desc: 'Predefined subroutine' },
  { key: 'round', label: 'Rounded', fullLabel: 'Rounded Box', letter: 'R', hue: 200, open: '(', close: ')', desc: 'Rounded rectangle' },
  { key: 'circle', label: 'Circle', fullLabel: 'Circle (State)', letter: '●', hue: 35, open: '((', close: '))', desc: 'Circular state' },
];

export const FLOW_ADD_ITEMS = FLOW_SHAPES.slice(0, 5);

export const FLOW_ARROWS = [
  { key: '-->', op: '-->', label: 'Solid arrow', desc: 'Direct flow' },
  { key: '-.->', op: '-.->', label: 'Dotted arrow', desc: 'Optional or async flow' },
  { key: '==>', op: '==>', label: 'Thick arrow', desc: 'Primary / heavy flow' },
  { key: '---', op: '---', label: 'Open link', desc: 'Non-directional link' },
];

export const FLOW_LINE_COLORS = [
  { name: 'Default', color: '' },
  { name: 'Blue', color: '#2f6bd6' },
  { name: 'Emerald', color: '#16a34a' },
  { name: 'Amber', color: '#d97706' },
  { name: 'Purple', color: '#9333ea' },
  { name: 'Pink', color: '#db2777' },
  { name: 'Red', color: '#dc2626' },
  { name: 'Dark', color: '#1d1c1a' },
];

export const FLOW_COLOR_PRESETS = [
  { name: 'Blue', bg: '#eff6ff', border: '#3b82f6', color: '#1e40af' },
  { name: 'Emerald', bg: '#f0fdf4', border: '#22c55e', color: '#166534' },
  { name: 'Amber', bg: '#fffbeb', border: '#f59e0b', color: '#92400e' },
  { name: 'Purple', bg: '#faf5ff', border: '#a855f7', color: '#6b21a8' },
  { name: 'Pink', bg: '#fdf2f8', border: '#ec4899', color: '#9d174d' },
  { name: 'Slate', bg: '#f8fafc', border: '#64748b', color: '#1e293b' },
  { name: 'Red', bg: '#fef2f2', border: '#ef4444', color: '#991b1b' },
  { name: 'Dark', bg: '#0f172a', border: '#334155', color: '#f8fafc' },
];

export const DEFAULT_FLOW_CODE = `flowchart TD
    Start([Client Request]) [bg: #eff6ff, border: #3b82f6, color: #1e40af]
    Gateway[API Gateway] [bg: #f8fafc, border: #64748b, color: #1e293b]
    AuthCheck{Is Authenticated?} [bg: #fffbeb, border: #f59e0b, color: #92400e]
    ValidateToken[Validate JWT Token] [bg: #eff6ff, border: #3b82f6, color: #1e40af]
    PermCheck{Has Permissions?} [bg: #fffbeb, border: #f59e0b, color: #92400e]
    FetchDB[Query Database Record] [bg: #f0fdf4, border: #22c55e, color: #166534]
    UserDB[(Primary Database)] [bg: #fdf2f8, border: #ec4899, color: #9d174d]
    FormatResp[Transform Response Payload] [bg: #faf5ff, border: #a855f7, color: #6b21a8]
    Resp200([200 OK Response]) [bg: #f0fdf4, border: #22c55e, color: #166534]
    Resp401([401 Unauthorized]) [bg: #fef2f2, border: #ef4444, color: #991b1b]
    Resp403([403 Forbidden]) [bg: #fff7ed, border: #f97316, color: #9a3412]

    Start --> Gateway
    Gateway --> AuthCheck
    AuthCheck -->|Yes| ValidateToken
    AuthCheck -->|No| Resp401
    ValidateToken --> PermCheck
    PermCheck -->|Authorized| FetchDB
    PermCheck -->|Forbidden| Resp403
    FetchDB --> UserDB
    UserDB --> FormatResp
    FormatResp --> Resp200
`;

export function defaultColorsForShape(shapeKey) {
  if (shapeKey === 'diamond') return { bg: '#fffbeb', border: '#f59e0b', color: '#92400e' };
  if (shapeKey === 'stadium') return { bg: '#f0fdf4', border: '#22c55e', color: '#166534' };
  if (shapeKey === 'cylinder') return { bg: '#fdf2f8', border: '#ec4899', color: '#9d174d' };
  if (shapeKey === 'subroutine') return { bg: '#faf5ff', border: '#a855f7', color: '#6b21a8' };
  return { bg: '#eff6ff', border: '#3b82f6', color: '#1e40af' };
}

export function buildNewFlowNode(existingNodes = [], shapeKey = 'rect', customLabel = '') {
  const shapeDef = FLOW_SHAPES.find((s) => s.key === shapeKey) || FLOW_SHAPES[0];
  const baseName =
    shapeKey === 'diamond'
      ? 'Decision'
      : shapeKey === 'stadium'
      ? 'Terminal'
      : shapeKey === 'cylinder'
      ? 'Database'
      : shapeKey === 'subroutine'
      ? 'Subprocess'
      : 'Step';

  let counter = existingNodes.length + 1;
  const taken = new Set(existingNodes.map((n) => n.id.toLowerCase()));
  let newId = `${baseName}${counter}`;
  while (taken.has(newId.toLowerCase())) {
    counter += 1;
    newId = `${baseName}${counter}`;
  }

  const defaultLabel =
    customLabel ||
    (shapeKey === 'diamond'
      ? 'Condition?'
      : shapeKey === 'stadium'
      ? 'Start / End'
      : shapeKey === 'cylinder'
      ? 'Data Store'
      : shapeKey === 'subroutine'
      ? 'Subprocess'
      : `New ${baseName}`);

  return {
    id: newId,
    label: defaultLabel,
    shape: shapeDef.key,
    styles: defaultColorsForShape(shapeDef.key),
  };
}

// Helper to parse bracket styles: [bg: #fff, border: #333, color: #111]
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
  if (entries.length === 0) return '';
  return ` [${entries.join(', ')}]`;
}

export function formatEdgeStyles(styles) {
  if (!styles || typeof styles !== 'object') return '';
  const entries = [];
  if (styles.color) entries.push(`color: ${styles.color}`);
  else if (styles.stroke) entries.push(`color: ${styles.stroke}`);
  if (styles.labelcolor) entries.push(`labelcolor: ${styles.labelcolor}`);
  if (entries.length === 0) return '';
  return ` [${entries.join(', ')}]`;
}

export function getShapeInfo(rawNodeDecl) {
  for (const s of FLOW_SHAPES) {
    if (rawNodeDecl.startsWith(s.open) && rawNodeDecl.endsWith(s.close)) {
      const rawLabel = rawNodeDecl.slice(s.open.length, rawNodeDecl.length - s.close.length);
      const label = rawLabel.replace(/^"(.*)"$/, '$1');
      return { shape: s.key, label, open: s.open, close: s.close };
    }
  }
  return { shape: 'rect', label: rawNodeDecl.replace(/^"(.*)"$/, '$1'), open: '[', close: ']' };
}

export function formatNodeDefinition(id, label, shape = 'rect', styles = null) {
  const s = FLOW_SHAPES.find((x) => x.key === shape) || FLOW_SHAPES[0];
  const cleanLabel = String(label || id).replace(/"/g, "'");
  const needsQuotes = /[[\]{}()|]/.test(cleanLabel);
  const inner = needsQuotes ? `"${cleanLabel}"` : cleanLabel;
  const styleStr = styles ? formatBracketStyles(styles) : '';
  return `${id}${s.open}${inner}${s.close}${styleStr}`;
}

function parseNodeEndpointToken(tokenStr) {
  const cleaned = String(tokenStr || '').trim().replace(/:::[A-Za-z0-9_-]+$/, '').trim();
  const m = cleaned.match(
    /^([a-zA-Z0-9_-]+)(?:(\(\[[\s\S]*?\]\)|\{\{[\s\S]*?\}\}|\[\[[\s\S]*?\]\]|\[\([\s\S]*?\)\]|\(\([\s\S]*?\)\)|\[[\s\S]*?\]|\([\s\S]*?\)|\{[\s\S]*?\}))?$/
  );
  if (!m) return null;
  const id = m[1].trim();
  const shapeBody = m[2] ? m[2].trim() : null;
  if (!shapeBody) {
    return { id, hasExplicitShape: false };
  }
  const { shape, label } = getShapeInfo(shapeBody);
  return { id, label: label || id, shape, hasExplicitShape: true };
}

function normalizeArrowOperator(arrowRaw, pipeLabel = '') {
  const raw = String(arrowRaw || '').trim();
  let arrowType = '-->';
  let label = pipeLabel ? pipeLabel.trim() : '';

  if (raw.includes('-.->') || raw.startsWith('-.') || raw.includes('.->')) {
    arrowType = '-.->';
    const innerLabel = raw.replace(/^-\.\s*/, '').replace(/\s*\.->$/, '').trim();
    if (innerLabel && !label) label = innerLabel;
  } else if (raw.includes('==>') || raw.startsWith('==')) {
    arrowType = '==>';
    const innerLabel = raw.replace(/^==\s*/, '').replace(/\s*==>$/, '').trim();
    if (innerLabel && !label) label = innerLabel;
  } else if (raw.includes('-->') || raw.startsWith('--')) {
    if (raw === '---') {
      arrowType = '---';
    } else {
      arrowType = '-->';
      const innerLabel = raw.replace(/^--\s*/, '').replace(/\s*-->$/, '').trim();
      if (innerLabel && !label) label = innerLabel;
    }
  }

  return { arrowType, label };
}

/**
 * Parses Flowchart DSL into structured nodes, edges, and line ranges for editor highlighting.
 * Supports both standalone declarations and AI-generated inline declarations / chained edges.
 */
export function parseFlowchartDSL(code) {
  const lines = (code || '').split('\n');
  const nodes = [];
  const edges = [];
  const nodeMap = new Map();
  let direction = 'TD';

  const nodeTokenPart =
    `[a-zA-Z0-9_-]+(?:\\(\\[.*?\\]\\)|\\{\\{.*?\\}\\}|\\[\\[.*?\\]\\]|\\[\\(.*?\\)\\]|\\(\\(.*?\\)\\)|\\[.*?\\]|\\(.*?\\)|\\{.*?\\})?(?:::[a-zA-Z0-9_-]+)?`;
  const arrowOpRegex =
    /(-->|-\.->|==>|---|--\s+[^-\n]+?\s*-->|-\.\s*[^.\n]+?\s*\.->|==\s*[^=\n]+?\s*==>)\s*(?:\|([^|]*)\|)?/g;
  const nodeRegex =
    /^([a-zA-Z0-9_-]+)(\(\[.*?\]\)|\{\{.*?\}\}|\[\[.*?\]\]|\[\(.*?\)\]|\(\(.*?\)\)|\[.*?\]|\(.*?\)|\{.*?\})(?::::[a-zA-Z0-9_-]+)?(?:\s*\[((?:bg|fill|border|stroke|color)\s*:.*?)\])?$/i;
  const trailingStyleRegex =
    /\s*\[((?:bg|fill|border|stroke|color|linecolor|labelcolor|textcolor)\s*:[^\]]*)\]\s*$/i;

  const registerEndpoint = (ep, lineIndex, styles = null) => {
    if (!ep || !ep.id) return;
    const existing = nodeMap.get(ep.id);
    if (ep.hasExplicitShape) {
      nodeMap.set(ep.id, {
        id: ep.id,
        label: ep.label || existing?.label || ep.id,
        shape: ep.shape || existing?.shape || 'rect',
        styles: styles && Object.keys(styles).length ? styles : existing?.styles || {},
        lineIndex: existing ? existing.lineIndex : lineIndex,
      });
    } else if (!existing) {
      nodeMap.set(ep.id, {
        id: ep.id,
        label: ep.id,
        shape: 'rect',
        styles: {},
        lineIndex,
      });
    }
  };

  lines.forEach((rawLine, lineIndex) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('%%')) return;
    const headerMatch = line.match(/^(?:flowchart|graph)\s+([A-Z]{2})/i);
    if (headerMatch) {
      const rawDir = headerMatch[1].toUpperCase();
      direction = rawDir === 'TB' ? 'TD' : rawDir;
      return;
    }
    if (line.startsWith('subgraph') || line === 'end') return;
    if (line.startsWith('classDef') || line.startsWith('class ') || line.startsWith('style ') || line.startsWith('linkStyle ')) return;

    // Strip optional trailing custom style bracket `[color: #..., ...]` or `[bg: #..., ...]`
    let coreLine = line;
    let trailingStyles = {};
    const styleMatch = coreLine.match(trailingStyleRegex);
    if (styleMatch) {
      trailingStyles = parseBracketStyles(styleMatch[1]);
      coreLine = coreLine.slice(0, styleMatch.index).trim();
    }

    // 1. Check if line contains one or more arrow operators (supports single & chained edges + inline shapes)
    arrowOpRegex.lastIndex = 0;
    const arrowMatches = [];
    let am;
    while ((am = arrowOpRegex.exec(coreLine)) !== null) {
      arrowMatches.push({
        index: am.index,
        length: am[0].length,
        arrowRaw: am[1],
        pipeLabel: am[2] || '',
      });
    }

    if (arrowMatches.length > 0) {
      const segments = [];
      let cursor = 0;
      arrowMatches.forEach((m) => {
        segments.push(coreLine.slice(cursor, m.index).trim());
        cursor = m.index + m.length;
      });
      segments.push(coreLine.slice(cursor).trim());

      const parsedEndpoints = segments.map((seg) =>
        seg
          .split('&')
          .map((part) => parseNodeEndpointToken(part))
          .filter(Boolean)
      );

      let addedAnyEdge = false;
      for (let i = 0; i < arrowMatches.length; i += 1) {
        const sources = parsedEndpoints[i] || [];
        const targets = parsedEndpoints[i + 1] || [];
        const { arrowType, label } = normalizeArrowOperator(
          arrowMatches[i].arrowRaw,
          arrowMatches[i].pipeLabel
        );
        for (const src of sources) {
          registerEndpoint(src, lineIndex);
          for (const tgt of targets) {
            registerEndpoint(tgt, lineIndex);
            edges.push({
              from: src.id,
              to: tgt.id,
              label,
              arrowType,
              routing: 'stepAfter',
              styles: { ...trailingStyles },
              lineIndex,
              raw: rawLine,
            });
            addedAnyEdge = true;
          }
        }
      }

      if (addedAnyEdge) return;
    }

    // 2. Standalone explicit Node Declaration
    const nodeMatch = line.match(nodeRegex);
    if (nodeMatch) {
      const id = nodeMatch[1].trim();
      const shapeBody = nodeMatch[2].trim();
      const styleStr = nodeMatch[3];
      const styles = parseBracketStyles(styleStr);
      const { shape, label } = getShapeInfo(shapeBody);

      nodeMap.set(id, {
        id,
        label: label || id,
        shape,
        styles,
        lineIndex,
        raw: rawLine,
      });
    } else if (new RegExp(`^${nodeTokenPart}$`).test(coreLine)) {
      const ep = parseNodeEndpointToken(coreLine);
      if (ep && ep.hasExplicitShape) {
        registerEndpoint(ep, lineIndex, trailingStyles);
      }
    }
  });

  nodeMap.forEach((n) => nodes.push(n));

  return { nodes, edges, direction };
}

/**
 * Adds a new node (and optional connection from/to an existing node) into Flowchart DSL.
 */
export function addNodeToCode(
  code,
  {
    id,
    label,
    shape = 'rect',
    styles = null,
    connectFrom = null,
    connectTo = null,
    branchLabel = '',
    arrowType = '-->',
  }
) {
  const lines = (code || '').split('\n');
  let headerIndex = -1;
  let lastNodeDeclIdx = -1;

  const nodeRegex =
    /^([a-zA-Z0-9_-]+)(\(\[.*?\]\)|\{\{.*?\}\}|\[\[.*?\]\]|\[\(.*?\)\]|\(\(.*?\)\)|\[.*?\]|\(.*?\)|\{.*?\})(?:\s*\[(.*?)\])?$/;

  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i].trim();
    if (headerIndex === -1 && /^(flowchart|graph)\s+[A-Z]{2}/i.test(t)) {
      headerIndex = i;
    } else if (!/-->|-\.->|==>|---/.test(t) && nodeRegex.test(t)) {
      lastNodeDeclIdx = i;
    }
  }

  const nodeDecl = `    ${formatNodeDefinition(id, label, shape, styles)}`;
  const cleanBranch = String(branchLabel || '').replace(/[|\n\r]/g, ' ').trim();
  const labelPart = cleanBranch ? `|${cleanBranch}|` : '';
  const edgeLines = [];
  if (connectFrom) {
    edgeLines.push(`    ${connectFrom} ${arrowType}${labelPart} ${id}`);
  }
  if (connectTo) {
    edgeLines.push(`    ${id} ${arrowType}${labelPart} ${connectTo}`);
  }

  if (headerIndex === -1) {
    const body = [nodeDecl, ...edgeLines].join('\n');
    return `flowchart TD\n${body}\n${code || ''}`.trimEnd() + '\n';
  }

  const insertNodeAt = lastNodeDeclIdx !== -1 ? lastNodeDeclIdx + 1 : headerIndex + 1;
  lines.splice(insertNodeAt, 0, nodeDecl);

  if (edgeLines.length > 0) {
    while (lines.length > 1 && lines[lines.length - 1].trim() === '') {
      lines.pop();
    }
    lines.push(...edgeLines);
  }

  return lines.join('\n') + '\n';
}

/**
 * Inserts a new step directly onto an existing edge (splitting `from --> to` into `from --> newNode --> to`).
 */
export function insertNodeOnEdgeInCode(code, edgeIndex, { id, label, shape = 'rect', styles = null }) {
  const parsed = parseFlowchartDSL(code);
  const targetEdge = parsed.edges[edgeIndex];
  if (!targetEdge || targetEdge.lineIndex === -1) {
    return addNodeToCode(code, { id, label, shape, styles });
  }

  const lines = (code || '').split('\n');
  const arrow = targetEdge.arrowType || '-->';
  const labelPart = targetEdge.label ? `|${targetEdge.label}|` : '';
  const edgeStyleStr = formatEdgeStyles(targetEdge.styles);

  lines.splice(
    targetEdge.lineIndex,
    1,
    `    ${targetEdge.from} ${arrow}${labelPart} ${id}${edgeStyleStr}`,
    `    ${id} ${arrow} ${targetEdge.to}${edgeStyleStr}`
  );

  const headerIndex = lines.findIndex((l) => /^(flowchart|graph)\s+[A-Z]{2}/i.test(l.trim()));
  const nodeDecl = `    ${formatNodeDefinition(id, label, shape, styles)}`;
  if (headerIndex !== -1) {
    lines.splice(headerIndex + 1, 0, nodeDecl);
  } else {
    lines.unshift('flowchart TD', nodeDecl);
  }

  return lines.join('\n');
}

/**
 * Updates a node (id, label, shape, styles) across the code.
 */
export function updateNodeInCode(code, oldId, { id: newId, label, shape, styles }) {
  const lines = (code || '').split('\n');
  const targetId = newId || oldId;
  const targetShape = shape || 'rect';
  const targetLabel = label !== undefined ? label : oldId;

  let updatedDecl = false;
  const escapedOld = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const nodeDeclRegex = new RegExp(
    `^(\\s*)${escapedOld}(\\(\\[.*?\\]\\)|\\{\\{.*?\\}\\}|\\[\\[.*?\\]\\]|\\[\\(.*?\\)\\]|\\(\\(.*?\\)\\)|\\[.*?\\]|\\(.*?\\)|\\{.*?\\})(?:\\s*\\[.*?\\])?$`
  );

  const newLines = lines.map((line) => {
    if (!/-->|-\.->|==>|---/.test(line)) {
      const match = line.match(nodeDeclRegex);
      if (match) {
        updatedDecl = true;
        const indent = match[1] || '    ';
        const formatted = formatNodeDefinition(targetId, targetLabel, targetShape, styles);
        return `${indent}${formatted}`;
      }
    }

    if (newId && newId !== oldId) {
      return line
        .replace(new RegExp(`\\b${escapedOld}\\b(?=\\s*(?:-->|-.->|==>|---|\\|))`, 'g'), newId)
        .replace(new RegExp(`(?<=(?:-->|-.->|==>|---|\\|.*?\\|)\\s*)\\b${escapedOld}\\b`, 'g'), newId);
    }

    return line;
  });

  if (!updatedDecl) {
    const formatted = formatNodeDefinition(targetId, targetLabel, targetShape, styles);
    const headerIdx = newLines.findIndex((l) => /^(flowchart|graph)\s+[A-Z]{2}/i.test(l.trim()));
    if (headerIdx !== -1) {
      newLines.splice(headerIdx + 1, 0, `    ${formatted}`);
    } else {
      newLines.push(`    ${formatted}`);
    }
  }

  return newLines.join('\n');
}

/**
 * Deletes a node and all connecting edges from code.
 */
export function deleteNodeFromCode(code, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lines = (code || '').split('\n');
  const filtered = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    if (new RegExp(`^${escaped}(\\[|\\{|\\(|\\(\\[|\\[\\[|\\[\\()`).test(trimmed)) return false;
    if (new RegExp(`^${escaped}\\s*(-->|-.->|==>|---|--)`).test(trimmed)) return false;
    if (new RegExp(`(-->|-.->|==>|---|\\|.*?\\|)\\s*${escaped}(\\s|\\[|\\(|\\{|$)`).test(trimmed)) return false;
    return true;
  });

  return filtered.join('\n');
}

/**
 * Adds an edge between two nodes.
 */
export function addEdgeToCode(code, { from, to, label = '', arrowType = '-->', styles = null }) {
  const lines = (code || '').split('\n');
  while (lines.length > 1 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  const cleanLabel = String(label || '').replace(/[|\n\r]/g, ' ').trim();
  const labelPart = cleanLabel ? `|${cleanLabel}|` : '';
  const styleStr = formatEdgeStyles(styles);
  const edgeLine = `    ${from} ${arrowType}${labelPart} ${to}${styleStr}`;
  lines.push(edgeLine);
  return lines.join('\n') + '\n';
}

/**
 * Updates an edge at a specific index (supports changing endpoints, label, arrow, and line/label colors).
 * Flow connectors are always routed orthogonally.
 */
export function updateEdgeInCode(code, edgeIndex, { from, to, label, arrowType, styles }) {
  const parsed = parseFlowchartDSL(code);
  const target = parsed.edges[edgeIndex];
  if (!target || target.lineIndex === -1) return code;

  const lines = code.split('\n');
  const nextFrom = from !== undefined ? from : target.from;
  const nextTo = to !== undefined ? to : target.to;
  const newArrow = arrowType || target.arrowType || '-->';
  const rawLabel = label !== undefined ? label : target.label;
  const cleanLabel = String(rawLabel || '').replace(/[|\n\r]/g, ' ').trim();
  const labelPart = cleanLabel ? `|${cleanLabel}|` : '';

  const mergedStyles =
    styles !== undefined ? { ...(target.styles || {}), ...styles } : { ...(target.styles || {}) };
  Object.keys(mergedStyles).forEach((k) => {
    if (!mergedStyles[k]) delete mergedStyles[k];
  });
  const styleStr = formatEdgeStyles(mergedStyles);

  const updatedLine = `    ${nextFrom} ${newArrow}${labelPart} ${nextTo}${styleStr}`;
  lines[target.lineIndex] = updatedLine;

  // Strip any legacy non-orthogonal linkStyle interpolate lines
  return lines
    .filter((l) => !/^\s*linkStyle\s+\d+\s+interpolate\s+\w+/i.test(l.trim()))
    .join('\n');
}

/**
 * Deletes an edge at a specific index.
 */
export function deleteEdgeFromCode(code, edgeIndex) {
  const parsed = parseFlowchartDSL(code);
  const target = parsed.edges[edgeIndex];
  if (!target || target.lineIndex === -1) return code;

  const lines = code.split('\n');
  lines.splice(target.lineIndex, 1);

  return lines
    .filter((l) => !/^\s*linkStyle\s+\d+\s+interpolate\s+\w+/i.test(l.trim()))
    .join('\n');
}

/**
 * Syntax tokenizer for Flowchart DSL lines.
 */
export function tokenizeFlowLine(line) {
  if (/^\s*(%%|\/\/|#)/.test(line)) return [{ k: 'comment', t: line }];
  const tokens = [];
  const rx =
    /("(?:[^"\\]|\\.)*"|\|[^|]*\||\[(?:bg|color|labelcolor):[^\]]*\]|\b(?:flowchart|graph|subgraph|end|style|classDef|linkStyle|interpolate|TD|TB|LR|RL|BT)\b|-->|-\.->|==>|---|\[|\(|{|\)|}|])/g;
  let last = 0;
  let m;
  while ((m = rx.exec(line)) !== null) {
    if (m.index > last) {
      const pre = line.slice(last, m.index);
      tokens.push({ k: /^[A-Za-z_][\w-]*$/.test(pre.trim()) ? 'className' : 'plain', t: pre });
    }
    const v = m[0];
    if (v.startsWith('"') || v.startsWith('|')) tokens.push({ k: 'string', t: v });
    else if (v.startsWith('[') && v.includes(':')) tokens.push({ k: 'annotation', t: v });
    else if (/^(-->|-\.->|==>|---)$/.test(v)) tokens.push({ k: 'operator', t: v });
    else if (/^[[\](){}]+$/.test(v)) tokens.push({ k: 'brace', t: v });
    else tokens.push({ k: 'keyword', t: v });
    last = m.index + v.length;
  }
  if (last < line.length) {
    const tail = line.slice(last);
    tokens.push({ k: /^[A-Za-z_][\w-]*$/.test(tail.trim()) ? 'className' : 'plain', t: tail });
  }
  return tokens.length ? tokens : [{ k: 'plain', t: line }];
}
