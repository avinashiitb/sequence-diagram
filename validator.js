/**
 * DevScribe Sequence & Flow Diagram Plugin - Document Validator & Transformer
 *
 * Normalizes raw LLM / MCP content (both Mermaid Flowchart DSL and Sequence Diagram DSL)
 * into standard DevScribe `sequence-diagram` document blocks.
 * Resilient against markdown fences, JSON wrappers, `graph` aliases, and unquoted special chars.
 */

/**
 * Auto-quotes unquoted flowchart node labels that contain parentheses or colons
 * so Mermaid's parser never fails on e.g. `Step1[Call login() API]`.
 * @param {string} code
 * @returns {string}
 */
function sanitizeFlowchartDsl(code) {
  const lines = String(code || '').split('\n');
  const shapes = [
    ['([', '])'],
    ['[[', ']]'],
    ['[(', ')]'],
    ['((', '))'],
    ['{{', '}}'],
    ['[', ']'],
    ['{', '}'],
    ['(', ')'],
  ];

  return lines
    .filter((rawLine) => {
      const trimmed = rawLine.trim();
      // Strip non-orthogonal curve / linkStyle interpolate directives so connectors are always orthogonal
      if (/^linkStyle\s+\d+\s+interpolate\s+\w+/i.test(trimmed)) return false;
      if (/^%%\{\s*init\s*:[\s\S]*?curve[\s\S]*?\}%%$/i.test(trimmed)) return false;
      return true;
    })
    .map((rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('%%') || trimmed.startsWith('//')) return rawLine;
      // Normalize `graph TD` -> `flowchart TD`
      const graphHeader = rawLine.match(/^(\s*)graph\s+(TD|TB|LR|RL|BT)\b(.*)$/i);
      if (graphHeader) {
        return `${graphHeader[1]}flowchart ${graphHeader[2].toUpperCase() === 'TB' ? 'TD' : graphHeader[2].toUpperCase()}${graphHeader[3] || ''}`;
      }

      // Check standalone node declaration with optional trailing [bg: ..., border: ..., color: ...]
      const styleSuffixMatch = rawLine.match(/(\s*\[(?:bg|fill|border|stroke|color|linecolor|labelcolor|textcolor)\s*:[^\]]*\]\s*)$/i);
      const styleSuffix = styleSuffixMatch ? styleSuffixMatch[1] : '';
      const corePart = styleSuffix ? rawLine.slice(0, rawLine.length - styleSuffix.length) : rawLine;

      // Quote unquoted special-char labels on inline edge endpoints too (e.g. A[Call login()] --> B[Done])
      if (/-->|-\.->|==>|---/.test(corePart)) {
        const sanitizedCore = corePart.replace(
          /\b([a-zA-Z0-9_-]+)(\(\[[^\]]*?\]\)|\{\{[^}]*?\}\}|\[\[[^\]]*?\]\]|\[\([^)]*?\)\]|\(\([^)]*?\)\)|\[[^\]"]*?\]|\([^)"]*?\)|\{[^}"]*?\})/g,
          (full, id, body) => {
            for (const [open, close] of shapes) {
              if (body.startsWith(open) && body.endsWith(close)) {
                const inner = body.slice(open.length, body.length - close.length).trim();
                if (
                  inner &&
                  !inner.startsWith('"') &&
                  !inner.endsWith('"') &&
                  /[()[\]{}:;/]/.test(inner)
                ) {
                  return `${id}${open}"${inner.replace(/"/g, "'")}"${close}`;
                }
                break;
              }
            }
            return full;
          }
        );
        return `${sanitizedCore}${styleSuffix}`;
      }

      const idMatch = corePart.match(/^(\s*[a-zA-Z0-9_-]+)(.+)$/);
      if (!idMatch) return rawLine;

      const prefix = idMatch[1];
      const body = idMatch[2].trim();

      for (const [open, close] of shapes) {
        if (body.startsWith(open) && body.endsWith(close)) {
          const inner = body.slice(open.length, body.length - close.length).trim();
          if (
            inner &&
            !inner.startsWith('"') &&
            !inner.endsWith('"') &&
            /[()[\]{}:;/]/.test(inner)
          ) {
            const safeInner = inner.replace(/"/g, "'");
            return `${prefix}${open}"${safeInner}"${close}${styleSuffix}`;
          }
          break;
        }
      }

      return rawLine;
    })
    .join('\n');
}

/**
 * Detects whether DSL text represents a Flow Diagram ('flow') or Sequence Diagram ('sequence').
 * @param {string} code
 * @param {string} [explicitType]
 * @returns {'flow' | 'sequence'}
 */
function detectDiagramType(code, explicitType) {
  if (explicitType === 'flow' || explicitType === 'flowchart') return 'flow';
  if (explicitType === 'sequence') return 'sequence';

  const trimmed = String(code || '').trim();
  const firstMeaningful = trimmed
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('%%') && !l.startsWith('//') && !l.startsWith('#')) || '';

  if (/^(flowchart|graph)\b/i.test(firstMeaningful)) return 'flow';
  if (/^sequenceDiagram\b/i.test(firstMeaningful) || /^title\s*:/i.test(firstMeaningful)) return 'sequence';
  if (/^\s*(participant|actor|database)\s+/im.test(trimmed)) return 'sequence';
  if (/-->\|[^|]+\||-\.->|==>/.test(trimmed)) return 'flow';

  return 'sequence';
}

/**
 * Cleans diagram DSL code from raw LLM or MCP output.
 * @param {string} rawText
 * @returns {string}
 */
function cleanSequenceDsl(rawText) {
  if (typeof rawText !== 'string') return '';
  let text = rawText.trim();

  // Strip markdown code fences (```mermaid, ```flowchart, ```sequence, ```)
  if (text.startsWith('```')) {
    text = text
      .replace(/^```[a-zA-Z0-9_-]*\s*\n?/, '')
      .replace(/\n?```\s*$/, '')
      .trim();
  } else {
    const fencedMatch = text.match(/```(?:mermaid|flowchart|sequence|dsl)?\s*\n([\s\S]*?)\n?```/i);
    if (fencedMatch && fencedMatch[1]) {
      text = fencedMatch[1].trim();
    }
  }

  // Unwrap JSON wrapper if passed as stringified JSON object or array
  if (
    (text.startsWith('{') && text.endsWith('}')) ||
    (text.startsWith('[') && text.endsWith(']'))
  ) {
    try {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (_) {
        parsed = JSON.parse(text.replace(/[\r\n]+/g, '\\n'));
      }
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsed = parsed[0];
      }
      if (parsed && typeof parsed === 'object') {
        if (parsed.code && typeof parsed.code === 'string') {
          return cleanSequenceDsl(parsed.code);
        }
        if (parsed.data && typeof parsed.data === 'object' && typeof parsed.data.code === 'string') {
          return cleanSequenceDsl(parsed.data.code);
        }
        if (typeof parsed.content === 'string') {
          return cleanSequenceDsl(parsed.content);
        }
      }
    } catch (_) {}
  }

  if (text.startsWith('[') && text.endsWith(']')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed[0] && parsed[0].data && typeof parsed[0].data.code === 'string') {
        return cleanSequenceDsl(parsed[0].data.code);
      }
    } catch (_) {}
  }

  return text;
}

/**
 * Validates and transforms raw LLM or MCP content into `sequence-diagram` document blocks.
 * @param {string|Object|Array} rawContent
 * @returns {Array<Object>}
 */
function validateAndTransform(rawContent) {
  if (Array.isArray(rawContent) && rawContent.length > 0 && rawContent[0]) {
    const firstBlock = rawContent[0];
    if (
      firstBlock.type === 'sequence-diagram' &&
      firstBlock.data &&
      typeof firstBlock.data.code === 'string'
    ) {
      const cleaned = cleanSequenceDsl(firstBlock.data.code);
      const diagramType = detectDiagramType(cleaned, firstBlock.data.diagramType);
      const finalCode = diagramType === 'flow' ? sanitizeFlowchartDsl(cleaned) : cleaned;
      return [
        {
          ...firstBlock,
          type: 'sequence-diagram',
          data: {
            viewMode: 'split',
            isEditorCollapsed: false,
            editorWidth: 440,
            ...firstBlock.data,
            diagramType,
            typeChosen: true,
            code: finalCode,
          },
        },
      ];
    }
    if (firstBlock.data) {
      return validateAndTransform(firstBlock.data);
    }
  }

  let code = '';
  let explicitType = null;
  let extraData = {};

  if (typeof rawContent === 'string') {
    code = cleanSequenceDsl(rawContent);
  } else if (rawContent && typeof rawContent === 'object') {
    explicitType = rawContent.diagramType || rawContent.data?.diagramType || null;
    if (rawContent.nodePositions) extraData.nodePositions = rawContent.nodePositions;
    if (rawContent.edgePositions) extraData.edgePositions = rawContent.edgePositions;
    if (rawContent.seqPositions) extraData.seqPositions = rawContent.seqPositions;

    if (typeof rawContent.code === 'string') {
      code = cleanSequenceDsl(rawContent.code);
    } else if (rawContent.data && typeof rawContent.data.code === 'string') {
      code = cleanSequenceDsl(rawContent.data.code);
      if (rawContent.data.nodePositions) extraData.nodePositions = rawContent.data.nodePositions;
      if (rawContent.data.edgePositions) extraData.edgePositions = rawContent.data.edgePositions;
      if (rawContent.data.seqPositions) extraData.seqPositions = rawContent.data.seqPositions;
    } else if (typeof rawContent.content === 'string') {
      code = cleanSequenceDsl(rawContent.content);
    } else {
      code = JSON.stringify(rawContent, null, 2);
    }
  }

  const diagramType = detectDiagramType(code, explicitType);

  if (!code || !code.trim()) {
    code =
      diagramType === 'flow'
        ? `flowchart TD\n    Start(["Start"]) [bg: #f0fdf4, border: #22c55e, color: #166534]\n    Process["Process Step"] [bg: #eff6ff, border: #3b82f6, color: #1e40af]\n    End(["Done"]) [bg: #f0fdf4, border: #22c55e, color: #166534]\n\n    Start --> Process\n    Process --> End\n`
        : `title: Sequence Diagram\n\nactor User as User\nparticipant App as Application\n\nUser -> App: Request\nApp --> User: Response\n`;
  } else if (diagramType === 'flow') {
    code = sanitizeFlowchartDsl(code);
  }

  return [
    {
      type: 'sequence-diagram',
      data: {
        diagramType,
        typeChosen: true,
        code,
        viewMode: 'split',
        isEditorCollapsed: false,
        editorWidth: 440,
        ...extraData,
      },
    },
  ];
}

const VIEW_SETTINGS = ["viewMode", "isEditorCollapsed", "editorWidth"];

function readBlock(payload) {
  let parsed = payload;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch (_) {
      return null;
    }
  }
  const block = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!block || !block.data || typeof block.data.code !== "string") return null;
  return block;
}

function mentionsId(code, id) {
  const escaped = String(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9_-])${escaped}([^A-Za-z0-9_-]|$)`, "m").test(code);
}

function flowDirection(code) {
  const match = code.match(/^\s*(?:flowchart|graph)\s+([A-Z]{2})/im);
  return match ? match[1].toUpperCase().replace("TB", "TD") : null;
}

function edgeLines(code) {
  return code
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /-->|-\.->|==>|---/.test(line))
    .join("\n");
}

function countNotes(code) {
  return code.split("\n").filter((line) => /^\s*note\b/i.test(line)).length;
}

function restoreLayout(newPayload, oldPayload) {
  const next = readBlock(newPayload);
  const prev = readBlock(oldPayload);
  if (!next || !prev || next.data.diagramType !== prev.data.diagramType) return newPayload;

  const data = { ...next.data };
  for (const key of VIEW_SETTINGS) {
    if (prev.data[key] !== undefined) data[key] = prev.data[key];
  }

  if (flowDirection(prev.data.code) === flowDirection(data.code)) {
    const nodePositions = Object.entries(prev.data.nodePositions || {}).filter(([id]) => mentionsId(data.code, id));
    if (nodePositions.length) data.nodePositions = Object.fromEntries(nodePositions);
    if (prev.data.edgePositions && edgeLines(prev.data.code) === edgeLines(data.code)) {
      data.edgePositions = prev.data.edgePositions;
    }
  }

  if (prev.data.seqPositions && countNotes(prev.data.code) === countNotes(data.code)) {
    data.seqPositions = prev.data.seqPositions;
  }

  return [{ ...next, data }];
}

module.exports = {
  cleanSequenceDsl,
  sanitizeFlowchartDsl,
  detectDiagramType,
  validateAndTransform,
  restoreLayout,
};
