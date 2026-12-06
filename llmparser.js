/**
 * DevScribe Sequence & Flow Diagram Plugin - LLM Parser
 *
 * Converts stored `sequence-diagram` document payloads (both Flow Diagrams and Sequence Diagrams)
 * into clean, LLM/MCP-readable DSL text and lightweight reference outlines.
 */

/**
 * Extracts block data object `{ diagramType, code }` from stored payload.
 * @param {*} rawPayload
 * @returns {{ diagramType: 'flow' | 'sequence', code: string }}
 */
function extractDiagramData(rawPayload) {
  if (!rawPayload) return { diagramType: 'sequence', code: '' };

  let data = rawPayload;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch (_) {
      const code = rawPayload.trim();
      const diagramType = /^\s*(flowchart|graph)\b/i.test(code) ? 'flow' : 'sequence';
      return { diagramType, code };
    }
  }

  if (Array.isArray(data)) {
    if (data.length > 0 && data[0]) {
      if (data[0].type === 'sequence-diagram' && data[0].data) {
        return extractDiagramData(data[0].data);
      }
      if (typeof data[0] === 'object' && (data[0].code !== undefined || data[0].content !== undefined)) {
        return extractDiagramData(data[0]);
      }
    }
    return { diagramType: 'sequence', code: '' };
  }

  if (data && typeof data === 'object') {
    const code =
      typeof data.code === 'string'
        ? data.code.trim()
        : data.data && typeof data.data.code === 'string'
        ? data.data.code.trim()
        : typeof data.content === 'string'
        ? data.content.trim()
        : '';
    const explicit = data.diagramType || data.data?.diagramType;
    const diagramType =
      explicit === 'flow' || /^\s*(flowchart|graph)\b/i.test(code) ? 'flow' : 'sequence';
    return { diagramType, code };
  }

  const fallback = String(rawPayload || '').trim();
  return {
    diagramType: /^\s*(flowchart|graph)\b/i.test(fallback) ? 'flow' : 'sequence',
    code: fallback,
  };
}

/**
 * Extracts raw DSL code string from `sequence-diagram` document payload.
 * @param {*} rawPayload
 * @returns {string}
 */
function extractDsl(rawPayload) {
  return extractDiagramData(rawPayload).code;
}

/**
 * Serializes `sequence-diagram` document into human/LLM-readable DSL text.
 * @param {*} documentPayload
 * @returns {string}
 */
function parseToLlmFormat(documentPayload) {
  return extractDsl(documentPayload);
}

/**
 * Lightweight outline summary for DevScribe ContextManager reference mode.
 * @param {*} documentPayload
 * @returns {string}
 */
function toReferenceText(documentPayload) {
  const { diagramType, code } = extractDiagramData(documentPayload);
  if (!code) return '(Empty diagram)';

  const lines = code
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%') && !l.startsWith('//'));

  if (diagramType === 'flow') {
    const edges = lines.filter((l) => /-->|-\.->|==>|---/.test(l));
    const nodes = lines.filter(
      (l) => !/^(flowchart|graph)\b/i.test(l) && !/^linkStyle\b/i.test(l) && !/-->|-\.->|==>|---/.test(l)
    );
    return `[Flow Diagram (Mermaid Flowchart) — ${nodes.length} node declarations, ${edges.length} connections]\n${lines
      .slice(0, 12)
      .join('\n')}${lines.length > 12 ? '\n...' : ''}`;
  }

  const participants = lines.filter((l) => /^(participant|actor|database)\s+/i.test(l));
  const messages = lines.filter((l) => /-+>+/.test(l));
  return `[Sequence Diagram — ${participants.length} participants, ${messages.length} messages]\n${participants
    .slice(0, 10)
    .join('\n')}`;
}

module.exports = {
  extractDiagramData,
  extractDsl,
  parseToLlmFormat,
  toReferenceText,
  serialize: parseToLlmFormat,
  toLlmText: parseToLlmFormat,
};
