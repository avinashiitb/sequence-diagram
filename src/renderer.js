import mermaid from 'mermaid';
import { preprocessMermaidCode } from './preprocessor';
import { parseFlowchartDSL } from './utils/flowSync';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Helper to preprocess flowchart code with custom bracket styles
export function preprocessFlowchartCode(code) {
  const lines = (code || '').split('\n');
  const cleanLines = [];
  const styles = [];

  const nodeBracketRegex =
    /^(\s*[a-zA-Z0-9_-]+(?:\(\[[\s\S]*?\]\)|\{\{[\s\S]*?\}\}|\[\[[\s\S]*?\]\]|\[\([\s\S]*?\)\]|\(\([\s\S]*?\)\)|\[[\s\S]*?\]|\([\s\S]*?\)|(?:\{[\s\S]*?\})))\s*(\[[^\]]*\])\s*$/;
  const edgeBracketRegex =
    /^(\s*[a-zA-Z0-9_-]+\s*(?:-->|-.->|==>|---|--\s*.*?\s*-->|-\.\s*.*?\s*\.->|==\s*.*?\s*==>)\s*(?:\|[^|]*\|)?\s*[a-zA-Z0-9_-]+)\s*(\[[^\]]*\])\s*$/;

  lines.forEach((line) => {
    const nodeMatch = line.match(nodeBracketRegex);
    const edgeMatch = line.match(edgeBracketRegex);

    if (nodeMatch) {
      const nodeDecl = nodeMatch[1];
      const stylePart = nodeMatch[2].slice(1, -1);
      const idMatch = nodeDecl.trim().match(/^([a-zA-Z0-9_-]+)/);
      if (idMatch) {
        const id = idMatch[1];
        const styleRules = [];
        stylePart.split(',').forEach((kv) => {
          const [k, v] = kv.split(':').map((s) => s && s.trim());
          if (k && v) {
            if (k === 'bg' || k === 'fill') styleRules.push('fill:' + v);
            else if (k === 'border' || k === 'stroke') styleRules.push('stroke:' + v);
            else if (k === 'color') styleRules.push('color:' + v);
          }
        });
        if (styleRules.length) styles.push(`    style ${id} ${styleRules.join(',')}`);
      }
      cleanLines.push(nodeDecl);
    } else if (edgeMatch) {
      cleanLines.push(edgeMatch[1]);
    } else {
      cleanLines.push(line);
    }
  });

  return cleanLines.concat(styles).join('\n');
}

export function parseTranslate(transformStr) {
  if (!transformStr) return { x: 0, y: 0 };
  const m = String(transformStr).match(/translate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/i);
  if (!m) return { x: 0, y: 0 };
  return {
    x: parseFloat(m[1]) || 0,
    y: m[2] !== undefined ? parseFloat(m[2]) || 0 : 0,
  };
}

/**
 * Computes the exact bounding box of `shapeEl` in `groupEl`'s local coordinate space.
 * Fixes Mermaid v11 `<polygon transform="translate(-w/2, h/2)">` offset on Decision diamonds.
 */
export function getShapeBoxInGroup(groupEl, shapeEl) {
  const raw = shapeEl.getBBox();

  // Accumulate any explicit translate(...) attributes between shapeEl and groupEl
  let tx = 0;
  let ty = 0;
  let cur = shapeEl;
  while (cur && cur !== groupEl) {
    const t = parseTranslate(cur.getAttribute?.('transform'));
    tx += t.x;
    ty += t.y;
    cur = cur.parentNode;
  }

  // When rendered on screen with valid CTM, compute exact relative transform matrix
  if (typeof groupEl.getScreenCTM === 'function' && typeof shapeEl.getScreenCTM === 'function') {
    try {
      const gCTM = groupEl.getScreenCTM();
      const sCTM = shapeEl.getScreenCTM();
      if (gCTM && sCTM && Math.abs(gCTM.a) > 1e-4 && Math.abs(gCTM.d) > 1e-4) {
        const rel = gCTM.inverse().multiply(sCTM);
        const corners = [
          [raw.x, raw.y],
          [raw.x + raw.width, raw.y],
          [raw.x, raw.y + raw.height],
          [raw.x + raw.width, raw.y + raw.height],
        ].map(([px, py]) => ({
          x: rel.a * px + rel.c * py + rel.e,
          y: rel.b * px + rel.d * py + rel.f,
        }));
        const xs = corners.map((c) => c.x);
        const ys = corners.map((c) => c.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
      }
    } catch (_) {}
  }

  return { x: raw.x + tx, y: raw.y + ty, width: raw.width, height: raw.height };
}

/**
 * Simple solid black dot connector handle positioned right on a node's edge.
 */
function createHandleElement({
  cx,
  cy,
  side,
  nodeId,
  handleAttr = 'data-flow-handle',
  idAttr = 'data-node-id',
}) {
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', 'flow-node-handle-group');
  g.setAttribute(handleAttr, side);
  g.setAttribute(idAttr, nodeId);
  g.setAttribute('transform', `translate(${cx}, ${cy})`);

  const hit = document.createElementNS(SVG_NS, 'circle');
  hit.setAttribute('class', 'flow-node-handle-hit');
  hit.setAttribute('cx', '0');
  hit.setAttribute('cy', '0');
  hit.setAttribute('r', '10');

  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('class', 'flow-node-handle-dot');
  dot.setAttribute('cx', '0');
  dot.setAttribute('cy', '0');
  dot.setAttribute('r', '5.25');

  const title = document.createElementNS(SVG_NS, 'title');
  title.textContent = 'Drag to connect or click to add flow';

  g.appendChild(title);
  g.appendChild(hit);
  g.appendChild(dot);
  return g;
}

function roundedOrthogonalPath(pts, radius = 6) {
  if (pts.length < 2) return '';
  if (pts.length === 2) {
    return `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y}`;
  }
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const dx1 = prev.x - curr.x;
    const dy1 = prev.y - curr.y;
    const len1 = Math.hypot(dx1, dy1);
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 1 || len2 < 1) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }
    const r = Math.min(radius, len1 / 2, len2 / 2);
    const p1x = curr.x + (dx1 / len1) * r;
    const p1y = curr.y + (dy1 / len1) * r;
    const p2x = curr.x + (dx2 / len2) * r;
    const p2y = curr.y + (dy2 / len2) * r;
    d += ` L ${p1x} ${p1y} Q ${curr.x} ${curr.y} ${p2x} ${p2y}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function getAnchorPoint(rect, side, pad = 0) {
  if (side === 'top') return { x: rect.cx, y: rect.top - pad };
  if (side === 'bottom') return { x: rect.cx, y: rect.bottom + pad };
  if (side === 'left') return { x: rect.left - pad, y: rect.cy };
  return { x: rect.right + pad, y: rect.cy };
}

function computeDynamicFlowEdge(rectA, rectB, routing = 'stepAfter', hasArrow = true) {
  const dx = rectB.cx - rectA.cx;
  const arrowGap = hasArrow ? 4 : 0;

  let sourceSide = 'bottom';
  let targetSide = 'top';
  let useLBend = false;

  if (rectB.top > rectA.bottom + 8) {
    if (Math.abs(dx) > rectA.w * 0.72) {
      sourceSide = dx > 0 ? 'right' : 'left';
      targetSide = 'top';
      useLBend = true;
    } else {
      sourceSide = 'bottom';
      targetSide = 'top';
    }
  } else if (rectB.bottom < rectA.top - 8) {
    if (Math.abs(dx) > rectA.w * 0.72) {
      sourceSide = dx > 0 ? 'right' : 'left';
      targetSide = 'bottom';
      useLBend = true;
    } else {
      sourceSide = 'top';
      targetSide = 'bottom';
    }
  } else if (dx >= 0) {
    sourceSide = 'right';
    targetSide = 'left';
  } else {
    sourceSide = 'left';
    targetSide = 'right';
  }

  const s = getAnchorPoint(rectA, sourceSide, 0);
  const t = getAnchorPoint(rectB, targetSide, arrowGap);

  if (routing === 'linear') {
    return {
      d: `M ${s.x} ${s.y} L ${t.x} ${t.y}`,
      midX: (s.x + t.x) / 2,
      midY: (s.y + t.y) / 2,
    };
  }

  if (routing === 'basis') {
    const cOffX = sourceSide === 'left' ? -50 : sourceSide === 'right' ? 50 : 0;
    const cOffY = sourceSide === 'top' ? -50 : sourceSide === 'bottom' ? 50 : 0;
    const tOffX = targetSide === 'left' ? -50 : targetSide === 'right' ? 50 : 0;
    const tOffY = targetSide === 'top' ? -50 : targetSide === 'bottom' ? 50 : 0;
    const c1x = s.x + cOffX;
    const c1y = s.y + cOffY;
    const c2x = t.x + tOffX;
    const c2y = t.y + tOffY;
    return {
      d: `M ${s.x} ${s.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${t.x} ${t.y}`,
      midX: 0.125 * s.x + 0.375 * c1x + 0.375 * c2x + 0.125 * t.x,
      midY: 0.125 * s.y + 0.375 * c1y + 0.375 * c2y + 0.125 * t.y,
    };
  }

  // Orthogonal / stepAfter routing
  let pts;
  let midX;
  let midY;

  if (useLBend) {
    pts = [s, { x: t.x, y: s.y }, t];
    midX = t.x;
    midY = (s.y + t.y) / 2;
  } else if (sourceSide === 'bottom' || sourceSide === 'top') {
    if (Math.abs(s.x - t.x) < 1.5) {
      pts = [s, t];
      midX = s.x;
      midY = (s.y + t.y) / 2;
    } else {
      const mY = (s.y + t.y) / 2;
      pts = [s, { x: s.x, y: mY }, { x: t.x, y: mY }, t];
      midX = (s.x + t.x) / 2;
      midY = mY;
    }
  } else if (Math.abs(s.y - t.y) < 1.5) {
    pts = [s, t];
    midX = (s.x + t.x) / 2;
    midY = s.y;
  } else {
    const mX = (s.x + t.x) / 2;
    pts = [s, { x: mX, y: s.y }, { x: mX, y: t.y }, t];
    midX = mX;
    midY = (s.y + t.y) / 2;
  }

  return {
    d: roundedOrthogonalPath(pts, 6),
    midX,
    midY,
  };
}

/**
 * Applies user-dragged node positions (`nodePositions = { [id]: { dx, dy } }`) directly to the live
 * Flowchart SVG and dynamically re-routes all connected edges, hitboxes, labels, and edge handles at 60fps.
 */
export function applyFlowPositionsToDOM(paperEl, code, nodePositions = {}) {
  if (!paperEl) return;
  const parsed = parseFlowchartDSL(code || '');
  const nodeEls = new Map();
  const nodeRects = new Map();

  paperEl.querySelectorAll('g[data-component-type="flow-node"]').forEach((g) => {
    const id = g.getAttribute('data-component-id');
    if (!id) return;
    const baseX = parseFloat(g.getAttribute('data-base-x') || '0');
    const baseY = parseFloat(g.getAttribute('data-base-y') || '0');
    const bx = parseFloat(g.getAttribute('data-box-x') || '-60');
    const by = parseFloat(g.getAttribute('data-box-y') || '-20');
    const bw = parseFloat(g.getAttribute('data-box-w') || '120');
    const bh = parseFloat(g.getAttribute('data-box-h') || '40');

    const off = nodePositions[id] || { dx: 0, dy: 0 };
    const cx = baseX + (off.dx || 0);
    const cy = baseY + (off.dy || 0);

    g.setAttribute('transform', `translate(${cx}, ${cy})`);
    nodeEls.set(id, g);
    nodeRects.set(id, {
      cx,
      cy,
      left: cx + bx,
      right: cx + bx + bw,
      top: cy + by,
      bottom: cy + by + bh,
      w: bw,
      h: bh,
      moved: Math.abs(off.dx || 0) > 0.5 || Math.abs(off.dy || 0) > 0.5,
    });
  });

  const edgePaths = Array.from(paperEl.querySelectorAll('path[data-component-type="flow-edge"]:not(.seq-hitbox)'));
  const edgeHitboxes = Array.from(paperEl.querySelectorAll('path.seq-hitbox[data-component-type="flow-edge"]'));
  const edgeLabels = Array.from(paperEl.querySelectorAll('g.edgeLabel'));

  parsed.edges.forEach((edge, idx) => {
    const pathEl = edgePaths[idx];
    if (!pathEl) return;
    const hitbox = edgeHitboxes[idx];
    const addBtn = paperEl.querySelector(`g.flow-edge-add-btn[data-edge-add-index="${idx}"]`);

    // Match label by data-id or fallback to index
    const pathId = pathEl.getAttribute('id');
    const labelG =
      (pathId &&
        edgeLabels.find((lg) => lg.querySelector(`[data-id="${pathId}"]`))) ||
      edgeLabels[idx];

    const rA = nodeRects.get(edge.from);
    const rB = nodeRects.get(edge.to);
    if (!rA || !rB) return;

    if (!rA.moved && !rB.moved) {
      // Restore original Mermaid geometry if both endpoints are at default layout position
      const origD = pathEl.getAttribute('data-orig-d');
      if (origD) {
        pathEl.setAttribute('d', origD);
        if (hitbox) hitbox.setAttribute('d', origD);
      }
      if (labelG) {
        const origTf = labelG.getAttribute('data-orig-transform');
        if (origTf !== null) labelG.setAttribute('transform', origTf);
      }
      if (addBtn) {
        const origBtnTf = addBtn.getAttribute('data-orig-transform');
        if (origBtnTf) addBtn.setAttribute('transform', origBtnTf);
      }
      return;
    }

    const hasArrow = edge.arrowType !== '---';
    const { d, midX, midY } = computeDynamicFlowEdge(rA, rB, edge.routing || 'stepAfter', hasArrow);
    pathEl.setAttribute('d', d);
    if (hitbox) hitbox.setAttribute('d', d);
    if (labelG) {
      labelG.setAttribute('transform', `translate(${midX}, ${midY})`);
    }
    if (addBtn) {
      // Offset the quick-add handle slightly when the edge has a label so it never covers the label text
      let bx = midX;
      let by = midY;
      if (edge.label && typeof pathEl.getTotalLength === 'function') {
        try {
          const len = pathEl.getTotalLength();
          if (len > 30) {
            const pt = pathEl.getPointAtLength(len * 0.28);
            bx = pt.x;
            by = pt.y;
          }
        } catch (_) {
          by = midY - 18;
        }
      }
      addBtn.setAttribute('transform', `translate(${bx}, ${by})`);
    }
  });
}

/**
 * Applies user-dragged note/participant offsets in Sequence Diagram mode.
 */
export function applySequencePositionsToDOM(paperEl, seqPositions = {}) {
  if (!paperEl || !seqPositions) return;

  // Move notes freely in X/Y
  paperEl.querySelectorAll('g[data-component-type="note"]').forEach((ng) => {
    const idx = ng.getAttribute('data-component-index');
    const key = `note:${idx}`;
    const off = seqPositions[key];
    const baseX = parseFloat(ng.getAttribute('data-base-x') || '0');
    const baseY = parseFloat(ng.getAttribute('data-base-y') || '0');
    const dx = off?.dx || 0;
    const dy = off?.dy || 0;
    ng.setAttribute('transform', `translate(${baseX + dx}, ${baseY + dy})`);
  });
}

// Helper to post-process flowchart SVG for interactivity, accurate black dot handles, and draggable nodes
function postProcessFlowchart(paperEl, code, isPreview = false, nodePositions = {}) {
  const parsed = parseFlowchartDSL(code);
  const nodeGroups = Array.from(paperEl.querySelectorAll('g.node'));

  nodeGroups.forEach((g) => {
    let nodeId = '';
    const idAttr = g.getAttribute('id') || '';
    const idMatch = idAttr.match(/^flowchart-(.+?)-\d+$/);
    if (idMatch) {
      nodeId = idMatch[1];
    } else {
      for (const n of parsed.nodes) {
        if (idAttr.includes(n.id) || g.classList.contains(n.id)) {
          nodeId = n.id;
          break;
        }
      }
    }

    if (!nodeId) {
      const text = g.textContent.trim();
      const found = parsed.nodes.find((n) => n.label === text || n.id === text);
      if (found) nodeId = found.id;
    }

    if (nodeId) {
      g.setAttribute('data-component-type', 'flow-node');
      g.setAttribute('data-component-id', nodeId);
      g.classList.add('seq-selectable');

      const baseTf = parseTranslate(g.getAttribute('transform'));
      g.setAttribute('data-base-x', String(baseTf.x));
      g.setAttribute('data-base-y', String(baseTf.y));

      // Select outer border shape directly under `g` (.label-container covers rect, polygon, stadium <g>, cylinder, subroutine)
      const shapeEl =
        g.querySelector(
          ':scope > .label-container, :scope > polygon, :scope > circle, :scope > path, :scope > rect'
        ) || g;

      try {
        const bbox = shapeEl ? getShapeBoxInGroup(g, shapeEl) : g.getBBox();
        if (bbox && (bbox.width > 0 || bbox.height > 0)) {
          g.setAttribute('data-box-x', String(bbox.x));
          g.setAttribute('data-box-y', String(bbox.y));
          g.setAttribute('data-box-w', String(bbox.width));
          g.setAttribute('data-box-h', String(bbox.height));

          if (!isPreview) {
            const midX = bbox.x + bbox.width / 2;
            const midY = bbox.y + bbox.height / 2;
            const handles = [
              { side: 'top', cx: midX, cy: bbox.y },
              { side: 'right', cx: bbox.x + bbox.width, cy: midY },
              { side: 'bottom', cx: midX, cy: bbox.y + bbox.height },
              { side: 'left', cx: bbox.x, cy: midY },
            ];
            handles.forEach((h) => {
              g.appendChild(
                createHandleElement({
                  cx: h.cx,
                  cy: h.cy,
                  side: h.side,
                  nodeId,
                  handleAttr: 'data-flow-handle',
                  idAttr: 'data-node-id',
                })
              );
            });
          }
        }
      } catch (_) {}
    }
  });

  // Flowchart edge paths and markers
  paperEl.querySelectorAll('marker').forEach((m) => {
    m.style.pointerEvents = 'none';
    m.querySelectorAll('*').forEach((el) => {
      el.style.pointerEvents = 'none';
    });
  });

  const edgePaths = Array.from(paperEl.querySelectorAll('path.path, path.flowchart-link'));
  const edgeLabels = Array.from(paperEl.querySelectorAll('g.edgeLabel'));

  edgeLabels.forEach((labelG, idx) => {
    labelG.setAttribute('data-component-type', 'flow-edge');
    labelG.setAttribute('data-component-index', String(idx));
    labelG.setAttribute('data-orig-transform', labelG.getAttribute('transform') || '');
    labelG.classList.add('seq-selectable');

    const fo = labelG.querySelector('foreignObject');
    if (fo) fo.style.overflow = 'visible';

    const bgDiv = labelG.querySelector('.labelBkg');
    if (bgDiv) bgDiv.style.setProperty('background-color', 'transparent', 'important');

    const spanEl = labelG.querySelector('span.edgeLabel');
    if (spanEl && spanEl.textContent.trim().length > 0) {
      spanEl.style.setProperty('display', 'inline-flex', 'important');
      spanEl.style.setProperty('align-items', 'center', 'important');
      spanEl.style.setProperty('padding', '3px 9px', 'important');
      spanEl.style.setProperty('border-radius', '6px', 'important');
      spanEl.style.setProperty('line-height', '1.35', 'important');
      spanEl.style.setProperty('white-space', 'nowrap', 'important');

      // Ensure foreignObject & inner centering match padded pill dimensions
      if (fo) {
        try {
          const r = spanEl.getBoundingClientRect();
          const innerLabelG = labelG.querySelector('g.label');
          if (r.width > 0 && r.height > 0) {
            // Convert screen px to SVG local units using getScreenCTM scale if zoomed
            let scale = 1;
            if (typeof labelG.getScreenCTM === 'function') {
              const ctm = labelG.getScreenCTM();
              if (ctm && Math.abs(ctm.a) > 1e-3) scale = Math.abs(ctm.a);
            }
            const w = Math.ceil(r.width / scale);
            const h = Math.ceil(r.height / scale);
            fo.setAttribute('width', String(w));
            fo.setAttribute('height', String(h));
            if (innerLabelG) {
              innerLabelG.setAttribute('transform', `translate(${-w / 2}, ${-h / 2})`);
            }
          }
        } catch (_) {}
      }
    }
  });

  edgePaths.forEach((pathEl, idx) => {
    const edgeData = parsed.edges[idx];
    const pathId = pathEl.getAttribute('id');
    const matchedLabelG =
      (pathId && edgeLabels.find((lg) => lg.querySelector(`[data-id="${pathId}"]`))) ||
      edgeLabels[idx];

    pathEl.setAttribute('data-component-type', 'flow-edge');
    pathEl.setAttribute('data-component-index', String(idx));
    pathEl.setAttribute('data-orig-d', pathEl.getAttribute('d') || '');
    pathEl.classList.add('seq-selectable');

    // Apply custom line & arrowhead color + custom label color if defined on this edge
    const lineColor =
      edgeData?.styles?.color || edgeData?.styles?.stroke || edgeData?.styles?.linecolor;
    const labelColor =
      edgeData?.styles?.labelcolor || edgeData?.styles?.textcolor || lineColor;

    if (lineColor) {
      pathEl.setAttribute('data-has-custom-color', 'true');
      pathEl.style.setProperty('stroke', lineColor, 'important');

      ['marker-end', 'marker-start'].forEach((attrName) => {
        const markerAttr = pathEl.getAttribute(attrName);
        if (!markerAttr) return;
        const markerIdMatch = markerAttr.match(/#([\w-]+)/);
        if (!markerIdMatch) return;
        const markerId = markerIdMatch[1];
        const originalMarker = paperEl.querySelector(`[id="${markerId}"]`);
        if (originalMarker) {
          const newMarkerId = `${markerId}-flow-${idx}-${attrName}`;
          let customMarker = paperEl.querySelector(`[id="${newMarkerId}"]`);
          if (!customMarker) {
            customMarker = originalMarker.cloneNode(true);
            customMarker.setAttribute('id', newMarkerId);
            originalMarker.parentNode.appendChild(customMarker);
          }
          customMarker.querySelectorAll('path, polygon, polyline, circle').forEach((p) => {
            p.style.setProperty('fill', lineColor, 'important');
            p.style.setProperty('stroke', lineColor, 'important');
          });
          pathEl.setAttribute(attrName, `url(#${newMarkerId})`);
        }
      });
    }

    if (labelColor && matchedLabelG) {
      matchedLabelG.querySelectorAll('span, p, div, text, tspan').forEach((el) => {
        el.style.setProperty('color', labelColor, 'important');
        el.style.setProperty('fill', labelColor, 'important');
      });
    }

    const hitbox = pathEl.cloneNode(false);
    hitbox.removeAttribute('id');
    hitbox.removeAttribute('marker-start');
    hitbox.removeAttribute('marker-end');
    hitbox.removeAttribute('data-has-custom-color');
    hitbox.setAttribute('class', 'seq-selectable seq-hitbox');
    hitbox.setAttribute('data-component-type', 'flow-edge');
    hitbox.setAttribute('data-component-index', String(idx));
    hitbox.style.setProperty('stroke', 'transparent', 'important');
    hitbox.style.setProperty('stroke-width', '24px', 'important');
    hitbox.style.setProperty('stroke-linecap', 'round', 'important');
    hitbox.style.setProperty('fill', 'none', 'important');
    hitbox.style.setProperty('cursor', 'pointer', 'important');
    hitbox.style.setProperty('pointer-events', 'stroke', 'important');
    pathEl.parentNode.insertBefore(hitbox, pathEl);

    if (!isPreview && typeof pathEl.getTotalLength === 'function') {
      try {
        const totalLen = pathEl.getTotalLength();
        if (totalLen > 24) {
          const ratio = edgeData?.label ? 0.28 : 0.5;
          const mid = pathEl.getPointAtLength(totalLen * ratio);
          const initTf = `translate(${mid.x}, ${mid.y})`;
          const addBtn = document.createElementNS(SVG_NS, 'g');
          addBtn.setAttribute('class', 'flow-edge-add-btn');
          addBtn.setAttribute('data-edge-add-index', String(idx));
          addBtn.setAttribute('data-orig-transform', initTf);
          addBtn.setAttribute('transform', initTf);

          const hit = document.createElementNS(SVG_NS, 'circle');
          hit.setAttribute('class', 'flow-edge-add-hit');
          hit.setAttribute('cx', '0');
          hit.setAttribute('cy', '0');
          hit.setAttribute('r', '12');

          const bg = document.createElementNS(SVG_NS, 'circle');
          bg.setAttribute('class', 'flow-edge-add-bg');
          bg.setAttribute('cx', '0');
          bg.setAttribute('cy', '0');
          bg.setAttribute('r', '5.25');

          const title = document.createElementNS(SVG_NS, 'title');
          title.textContent = 'Click or drag to insert / branch another flow from this edge';

          addBtn.appendChild(title);
          addBtn.appendChild(hit);
          addBtn.appendChild(bg);
          pathEl.parentNode.appendChild(addBtn);

          let hideTimer = null;
          const showBtn = () => {
            clearTimeout(hideTimer);
            addBtn.classList.add('visible');
            pathEl.classList.add('seq-hovered');
          };
          const hideBtn = () => {
            hideTimer = setTimeout(() => {
              if (!pathEl.classList.contains('seq-selected')) {
                addBtn.classList.remove('visible');
              }
              pathEl.classList.remove('seq-hovered');
            }, 90);
          };

          [hitbox, pathEl, addBtn, matchedLabelG].filter(Boolean).forEach((el) => {
            el.addEventListener('mouseenter', showBtn);
            el.addEventListener('mouseleave', hideBtn);
          });
        }
      } catch (_) {}
    }
  });

  if (nodePositions && Object.keys(nodePositions).length > 0) {
    applyFlowPositionsToDOM(paperEl, code, nodePositions);
  }
}

// Helper to extract style options from a Sequence DSL string
function extractStylesFromDSL(code) {
  const lines = (code || '').split('\n');
  const participants = [];
  const notes = [];
  const messages = [];
  const activations = [];

  const declRegex = /^(participant|actor|database)\s+(.+?)(?:\s+as\s+(.+))?$/i;
  const msgRegex = /^(.+?)\s*(-+>+)\s*(.+?)\s*:\s*(.+)$/;
  const actRegex = /^(activate|deactivate)\s+(.+)$/i;
  const noteRegex = /^note\s+(left of|right of|over)\s+(.+?)\s*:\s*(.+)$/i;

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) return;
    if (line.toLowerCase().replace(/\s/g, '') === 'sequencediagram') return;

    const bracketMatch = line.match(/\[(.*?)\]\s*$/);
    const styles = {};
    if (bracketMatch) {
      const styleStr = bracketMatch[1];
      styleStr.split(',').forEach((part) => {
        const kv = part.split(':');
        if (kv.length === 2) {
          styles[kv[0].trim().toLowerCase()] = kv[1].trim();
        }
      });
    }

    const cleanLine = line.replace(/\[(.*?)\]\s*$/, '').trim();

    const declMatch = cleanLine.match(declRegex);
    if (declMatch) {
      const alias = declMatch[2].trim();
      const label = declMatch[3] ? declMatch[3].trim() : alias;
      const truncatedLabel = label.length > 18 ? label.substring(0, 15) + '...' : label;
      participants.push({ alias, label: truncatedLabel, styles: Object.keys(styles).length ? styles : null });
    } else if (cleanLine.match(actRegex)) {
      if (cleanLine.toLowerCase().startsWith('activate')) {
        activations.push({ styles: Object.keys(styles).length ? styles : null });
      }
    } else if (cleanLine.match(noteRegex)) {
      notes.push({ styles: Object.keys(styles).length ? styles : null });
    } else if (cleanLine.match(msgRegex)) {
      messages.push({ styles: Object.keys(styles).length ? styles : null });
    }
  });

  return { participants, notes, messages, activations };
}

/**
 * Renders the sequence or flowchart diagram using Mermaid.js.
 */
export async function renderSequenceDiagram({
  code,
  paperEl,
  theme,
  diagramType,
  isPreview = false,
  nodePositions = {},
  seqPositions = {},
}) {
  if (!code || !paperEl) return null;

  const isDark = theme === 'dark';
  const isFlow = diagramType === 'flow' || /^\s*(flowchart|graph)\b/i.test(code);

  const preprocessedCode = isFlow
    ? preprocessFlowchartCode(code)
    : preprocessMermaidCode(code, isDark);

  const contentLines = preprocessedCode.split('\n').filter((l) => {
    const s = l.trim();
    if (
      !s ||
      s.startsWith('%') ||
      s.startsWith('{') ||
      s.startsWith('}') ||
      s.startsWith('"') ||
      s.startsWith('style ')
    )
      return false;
    if (s === 'sequenceDiagram' || /^(flowchart|graph)\s+[A-Z]{2}/i.test(s)) return false;
    return true;
  });

  if (contentLines.length === 0) {
    paperEl.innerHTML = '';
    return {
      paper: {
        scale: () => {},
        translate: () => {},
        remove: () => {
          paperEl.innerHTML = '';
        },
      },
    };
  }

  mermaid.initialize({
    startOnLoad: false,
    theme: isDark ? 'dark' : 'base',
    securityLevel: 'loose',
    fontFamily: '"Geist", "Inter", sans-serif',
    flowchart: {
      curve: 'stepAfter',
      htmlLabels: true,
      useMaxWidth: true,
    },
    themeVariables: {
      fontFamily: '"Geist", "Inter", sans-serif',
      fontSize: '12px',
      lineColor: isDark ? '#77746d' : '#8c877e',
      edgeLabelBackground: 'transparent',
    },
  });

  const uniqueId = `mermaid-diagram-${Date.now()}`;

  try {
    await mermaid.parse(preprocessedCode);
  } catch (err) {
    throw new Error(err.message || 'Syntax error in Mermaid diagram');
  }

  const { svg } = await mermaid.render(uniqueId, preprocessedCode);
  paperEl.innerHTML = svg;

  const svgEl = paperEl.querySelector('svg');
  if (svgEl) {
    svgEl.style.overflow = 'visible';
    const viewBox = svgEl.getAttribute('viewBox');
    if (viewBox) {
      const parts = viewBox.split(/\s+/).map(Number);
      if (parts.length === 4) {
        const [, , w, h] = parts;
        svgEl.style.width = `${w}px`;
        svgEl.style.height = `${h}px`;
        svgEl.style.maxWidth = 'none';
      }
    }
  }

  if (isFlow) {
    try {
      postProcessFlowchart(paperEl, code, isPreview, nodePositions);
    } catch (err) {
      console.warn('Flowchart post-process error:', err);
    }
    return {
      paper: {
        scale: () => {},
        translate: () => {},
        remove: () => {
          paperEl.innerHTML = '';
        },
      },
    };
  }

  // Post-process Sequence SVG DOM elements
  try {
    const metadata = extractStylesFromDSL(code);
    const textEls = Array.from(paperEl.querySelectorAll('text, tspan'));
    const lifelines = Array.from(paperEl.querySelectorAll('line.actor-line'));
    const numP = metadata.participants.length;
    const decoratedGroups = new Set();

    metadata.participants.forEach((p, idx) => {
      const alias = p.alias;
      const label = p.label;

      const matches = textEls.filter((el) => {
        const val = el.textContent.trim();
        const cleanVal = val.replace(/[\uF000-\uF8FF]/g, '').trim();
        return cleanVal === alias || (label && cleanVal === label);
      });

      const bg = p.styles?.fill || p.styles?.bg || p.styles?.bgcolor;
      const border = p.styles?.stroke || p.styles?.border || p.styles?.bordercolor;
      const color = p.styles?.color || p.styles?.textcolor || p.styles?.textColor;

      matches.forEach((textEl) => {
        const textContent = textEl.textContent.trim();
        const iconMatch = textContent.match(/^([\uF000-\uF8FF])\s*(.*)$/);

        if (iconMatch) {
          const icon = iconMatch[1];
          const labelText = iconMatch[2];
          textEl.innerHTML = '';

          const iconSpan = document.createElementNS(SVG_NS, 'tspan');
          iconSpan.textContent = icon;
          iconSpan.style.setProperty('font-family', '"Font Awesome 6 Free"', 'important');
          iconSpan.style.setProperty('font-weight', '900', 'important');
          if (color) iconSpan.style.setProperty('fill', color, 'important');

          const spaceSpan = document.createElementNS(SVG_NS, 'tspan');
          spaceSpan.textContent = ' ';

          const labelSpan = document.createElementNS(SVG_NS, 'tspan');
          labelSpan.textContent = labelText;
          labelSpan.style.setProperty('font-family', '"Geist", "Inter", sans-serif', 'important');
          labelSpan.style.setProperty('font-weight', '500', 'important');
          if (color) labelSpan.style.setProperty('fill', color, 'important');

          textEl.appendChild(iconSpan);
          textEl.appendChild(spaceSpan);
          textEl.appendChild(labelSpan);
        } else {
          textEl.style.setProperty('font-family', '"Geist", "Inter", sans-serif', 'important');
          textEl.style.setProperty('font-weight', '500', 'important');
          if (color) textEl.style.setProperty('fill', color, 'important');
        }

        const parentGroup = textEl.closest('g');
        if (parentGroup) {
          parentGroup.setAttribute('data-component-type', 'participant');
          parentGroup.setAttribute('data-component-alias', alias);
          parentGroup.setAttribute('data-component-index', String(idx));
          parentGroup.classList.add('seq-selectable');
          parentGroup.style.cursor = 'pointer';

          const shapes = parentGroup.querySelectorAll(
            'rect, circle:not(.flow-node-handle-dot):not(.flow-node-handle-hit), path'
          );
          shapes.forEach((shape) => {
            if (bg) shape.style.setProperty('fill', bg, 'important');
            if (border) shape.style.setProperty('stroke', border, 'important');
          });

          if (!isPreview && !decoratedGroups.has(parentGroup)) {
            decoratedGroups.add(parentGroup);
            const rectEl = parentGroup.querySelector('rect');
            if (rectEl) {
              try {
                const bbox = getShapeBoxInGroup(parentGroup, rectEl);
                if (bbox && bbox.width > 0) {
                  const midY = bbox.y + bbox.height / 2;
                  parentGroup.appendChild(
                    createHandleElement({
                      cx: bbox.x,
                      cy: midY,
                      side: 'left',
                      nodeId: alias,
                      handleAttr: 'data-seq-handle',
                      idAttr: 'data-participant-alias',
                    })
                  );
                  parentGroup.appendChild(
                    createHandleElement({
                      cx: bbox.x + bbox.width,
                      cy: midY,
                      side: 'right',
                      nodeId: alias,
                      handleAttr: 'data-seq-handle',
                      idAttr: 'data-participant-alias',
                    })
                  );
                }
              } catch (_) {}
            }
          }
        }
      });

      const lifelineIdx = numP - 1 - idx;
      const lifelineEl = lifelines[lifelineIdx];
      if (lifelineEl) {
        lifelineEl.setAttribute('data-component-type', 'participant');
        lifelineEl.setAttribute('data-component-alias', alias);
        lifelineEl.setAttribute('data-component-index', String(idx));
        lifelineEl.classList.add('seq-selectable');
        lifelineEl.style.cursor = 'pointer';
        if (border) lifelineEl.style.setProperty('stroke', border, 'important');

        const lineHitbox = lifelineEl.cloneNode(false);
        lineHitbox.removeAttribute('id');
        lineHitbox.removeAttribute('stroke-dasharray');
        lineHitbox.setAttribute('class', 'seq-selectable seq-hitbox');
        lineHitbox.setAttribute('data-component-type', 'participant');
        lineHitbox.setAttribute('data-component-alias', alias);
        lineHitbox.setAttribute('data-component-index', String(idx));
        lineHitbox.style.setProperty('stroke', 'transparent', 'important');
        lineHitbox.style.setProperty('stroke-width', '18px', 'important');
        lineHitbox.style.setProperty('fill', 'none', 'important');
        lineHitbox.style.setProperty('cursor', 'pointer', 'important');
        lineHitbox.style.setProperty('pointer-events', 'stroke', 'important');
        lifelineEl.parentNode.insertBefore(lineHitbox, lifelineEl);
      }
    });

    const noteGroups = Array.from(paperEl.querySelectorAll('g.note, g[data-et="note"]'));
    noteGroups.forEach((ng, idx) => {
      ng.setAttribute('data-component-type', 'note');
      ng.setAttribute('data-component-index', String(idx));
      const baseTf = parseTranslate(ng.getAttribute('transform'));
      ng.setAttribute('data-base-x', String(baseTf.x));
      ng.setAttribute('data-base-y', String(baseTf.y));
      ng.classList.add('seq-selectable');
    });

    metadata.notes.forEach((note, idx) => {
      if (!note.styles || !noteGroups[idx]) return;
      const bg = note.styles.fill || note.styles.bg || note.styles.bgcolor;
      const border = note.styles.stroke || note.styles.border || note.styles.bordercolor;
      const color = note.styles.color || note.styles.textcolor || note.styles.textColor;

      const rect = noteGroups[idx].querySelector('rect');
      if (rect) {
        if (bg) rect.style.setProperty('fill', bg, 'important');
        if (border) rect.style.setProperty('stroke', border, 'important');
      }

      const texts = noteGroups[idx].querySelectorAll('text, tspan');
      texts.forEach((el) => {
        if (color) el.style.setProperty('fill', color, 'important');
      });
    });

    const messageLines = Array.from(paperEl.querySelectorAll('path, line')).filter((el) => {
      const cls = el.getAttribute('class') || '';
      return cls.includes('messageLine');
    });

    const messageTexts = Array.from(paperEl.querySelectorAll('text')).filter((el) => {
      const cls = el.getAttribute('class') || '';
      return cls.includes('messageText');
    });

    paperEl.querySelectorAll('marker').forEach((m) => {
      m.style.pointerEvents = 'none';
      m.querySelectorAll('*').forEach((el) => {
        el.style.pointerEvents = 'none';
      });
    });

    messageLines.forEach((lineEl, idx) => {
      lineEl.setAttribute('data-component-type', 'message');
      lineEl.setAttribute('data-component-index', String(idx));
      lineEl.classList.add('seq-selectable');

      const hitbox = lineEl.cloneNode(false);
      hitbox.removeAttribute('id');
      hitbox.removeAttribute('marker-start');
      hitbox.removeAttribute('marker-end');
      hitbox.removeAttribute('stroke-dasharray');
      hitbox.setAttribute('class', 'seq-selectable seq-hitbox');
      hitbox.setAttribute('data-component-type', 'message');
      hitbox.setAttribute('data-component-index', String(idx));
      hitbox.style.setProperty('stroke', 'transparent', 'important');
      hitbox.style.setProperty('stroke-width', '26px', 'important');
      hitbox.style.setProperty('stroke-linecap', 'round', 'important');
      hitbox.style.setProperty('fill', 'none', 'important');
      hitbox.style.setProperty('cursor', 'pointer', 'important');
      hitbox.style.setProperty('pointer-events', 'stroke', 'important');
      lineEl.parentNode.insertBefore(hitbox, lineEl);

      const textEl = messageTexts[idx];
      const addHover = () => {
        lineEl.classList.add('seq-hovered');
        if (textEl) textEl.classList.add('seq-hovered');
      };
      const removeHover = () => {
        lineEl.classList.remove('seq-hovered');
        if (textEl) textEl.classList.remove('seq-hovered');
      };

      hitbox.addEventListener('mouseenter', addHover);
      hitbox.addEventListener('mouseleave', removeHover);
      lineEl.addEventListener('mouseenter', addHover);
      lineEl.addEventListener('mouseleave', removeHover);
      if (textEl) {
        textEl.addEventListener('mouseenter', addHover);
        textEl.addEventListener('mouseleave', removeHover);
      }
    });

    messageTexts.forEach((textEl, idx) => {
      textEl.setAttribute('data-component-type', 'message');
      textEl.setAttribute('data-component-index', String(idx));
      textEl.classList.add('seq-selectable');
    });

    metadata.messages.forEach((msg, idx) => {
      if (!msg.styles) return;
      const color = msg.styles.stroke || msg.styles.color || msg.styles.linecolor;
      const labelColor =
        msg.styles.labelcolor || msg.styles.textcolor || msg.styles.textColor || msg.styles.color;
      const isMoving =
        msg.styles.moving === 'true' || msg.styles.moving === 'yes' || msg.styles.moving === '1';

      const lineEl = messageLines[idx];
      if (lineEl) {
        if (color) {
          lineEl.setAttribute('data-has-custom-color', 'true');
          lineEl.style.setProperty('stroke', color, 'important');
          const markerAttr = lineEl.getAttribute('marker-end');
          if (markerAttr) {
            const markerIdMatch = markerAttr.match(/#([\w-]+)/);
            if (markerIdMatch) {
              const markerId = markerIdMatch[1];
              const originalMarker = paperEl.querySelector(`#${markerId}`);
              if (originalMarker) {
                const newMarkerId = `${markerId}-custom-${idx}`;
                let customMarker = paperEl.querySelector(`#${newMarkerId}`);
                if (!customMarker) {
                  customMarker = originalMarker.cloneNode(true);
                  customMarker.setAttribute('id', newMarkerId);
                  originalMarker.parentNode.appendChild(customMarker);
                }
                customMarker.querySelectorAll('path, polygon, polyline').forEach((p) => {
                  p.style.setProperty('fill', color, 'important');
                  p.style.setProperty('stroke', color, 'important');
                });
                lineEl.setAttribute('marker-end', `url(#${newMarkerId})`);
              }
            }
          }
        }

        if (isMoving) {
          const strokeDash = lineEl.getAttribute('stroke-dasharray');
          const isDotted = strokeDash && strokeDash !== 'none';
          const dashPattern = isDotted ? '2, 2' : '4, 2';
          lineEl.style.setProperty('stroke-dasharray', dashPattern, 'important');
          lineEl.style.setProperty('animation', 'mermaidFlowLine 1s linear infinite', 'important');
        }
      }

      const textEl = messageTexts[idx];
      if (textEl && labelColor) {
        textEl.style.setProperty('fill', labelColor, 'important');
        textEl.querySelectorAll('tspan').forEach((ts) => ts.style.setProperty('fill', labelColor, 'important'));
      }
    });

    const activations = Array.from(paperEl.querySelectorAll('rect.activation'));
    activations.forEach((actEl, idx) => {
      actEl.setAttribute('data-component-type', 'activation');
      actEl.setAttribute('data-component-index', String(idx));
      actEl.classList.add('seq-selectable');
    });

    metadata.activations.forEach((act, idx) => {
      if (!act.styles || !activations[idx]) return;
      const bg = act.styles.fill || act.styles.bg || act.styles.bgcolor;
      const border = act.styles.stroke || act.styles.border || act.styles.bordercolor;
      if (bg) activations[idx].style.setProperty('fill', bg, 'important');
      if (border) activations[idx].style.setProperty('stroke', border, 'important');
    });

    const paths = Array.from(paperEl.querySelectorAll('path'));
    paths.forEach((path) => {
      const d = path.getAttribute('d');
      if (!d) return;
      const match = d.match(
        /^M\s*([\d.-]+)[\s,]+([\d.-]+)\s*C\s*([\d.-]+)[\s,]+([\d.-]+)\s*([\d.-]+)[\s,]+([\d.-]+)\s*([\d.-]+)[\s,]+([\d.-]+)$/i
      );
      if (match) {
        const x1_f = parseFloat(match[1]);
        const y1_f = parseFloat(match[2]);
        const x_turn_f = parseFloat(match[3]);
        const x2_f = parseFloat(match[7]);
        const y2_f = parseFloat(match[8]);

        const height = Math.abs(y2_f - y1_f);
        const r = Math.min(6, height / 2);
        let newD = '';

        if (x_turn_f > x1_f) {
          newD =
            `M ${x1_f},${y1_f} ` +
            `L ${x_turn_f - r},${y1_f} ` +
            `A ${r},${r} 0 0,1 ${x_turn_f},${y1_f + r} ` +
            `L ${x_turn_f},${y2_f - r} ` +
            `A ${r},${r} 0 0,1 ${x_turn_f - r},${y2_f} ` +
            `L ${x2_f},${y2_f}`;
        } else {
          newD =
            `M ${x1_f},${y1_f} ` +
            `L ${x_turn_f + r},${y1_f} ` +
            `A ${r},${r} 0 0,0 ${x_turn_f},${y1_f + r} ` +
            `L ${x_turn_f},${y2_f - r} ` +
            `A ${r},${r} 0 0,0 ${x_turn_f + r},${y2_f} ` +
            `L ${x2_f},${y2_f}`;
        }
        path.setAttribute('d', newD);
      }
    });

    applySequencePositionsToDOM(paperEl, seqPositions);
  } catch (err) {
    console.warn('Post-render DOM styling warning:', err);
  }

  return {
    paper: {
      scale: () => {},
      translate: () => {},
      remove: () => {
        paperEl.innerHTML = '';
      },
    },
  };
}
