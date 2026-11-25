import mermaid from 'mermaid';
import { preprocessMermaidCode } from './preprocessor';
import { parseFlowchartDSL } from './utils/flowSync';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Helper to preprocess flowchart code with custom bracket styles and strip non-orthogonal curve directives
export function preprocessFlowchartCode(code) {
  const lines = (code || '').split('\n');
  const cleanLines = [];
  const styles = [];

  const nodeBracketRegex =
    /^(\s*[a-zA-Z0-9_-]+(?:\(\[[\s\S]*?\]\)|\{\{[\s\S]*?\}\}|\[\[[\s\S]*?\]\]|\[\([\s\S]*?\)\]|\(\([\s\S]*?\)\)|\[[\s\S]*?\]|\([\s\S]*?\)|(?:\{[\s\S]*?\}))(?:::[a-zA-Z0-9_-]+)?)\s*(\[(?:bg|fill|border|stroke|color)\s*:[^\]]*\])\s*$/i;
  const edgeTrailingStyleRegex =
    /\s*\[(?:color|stroke|linecolor|labelcolor|textcolor)\s*:[^\]]*\]\s*$/i;

  lines.forEach((line) => {
    const trimmed = line.trim();
    // Strip non-orthogonal linkStyle interpolate or curve init directives so connectors remain orthogonal
    if (/^linkStyle\s+\d+\s+interpolate\s+\w+/i.test(trimmed)) {
      return;
    }
    if (/^%%\{\s*init\s*:[\s\S]*?curve[\s\S]*?\}%%$/i.test(trimmed)) {
      return;
    }

    const hasArrow = /-->|-\.->|==>|---/.test(trimmed);
    const nodeMatch = !hasArrow ? line.match(nodeBracketRegex) : null;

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
            const lk = k.toLowerCase();
            if (lk === 'bg' || lk === 'fill') styleRules.push('fill:' + v);
            else if (lk === 'border' || lk === 'stroke') styleRules.push('stroke:' + v);
            else if (lk === 'color') styleRules.push('color:' + v);
          }
        });
        if (styleRules.length) styles.push(`    style ${id} ${styleRules.join(',')}`);
      }
      cleanLines.push(nodeDecl);
    } else if (hasArrow && edgeTrailingStyleRegex.test(line)) {
      cleanLines.push(line.replace(edgeTrailingStyleRegex, ''));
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

  let tx = 0;
  let ty = 0;
  let cur = shapeEl;
  while (cur && cur !== groupEl) {
    const t = parseTranslate(cur.getAttribute?.('transform'));
    tx += t.x;
    ty += t.y;
    cur = cur.parentNode;
  }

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
 * Connector ring dot handle positioned right at the middle of a node's edge.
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

function simplifyOrthogonalPoints(rawPts) {
  const deduped = [];
  rawPts.forEach((pt) => {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.5) {
      deduped.push({ x: pt.x, y: pt.y });
    }
  });
  if (deduped.length <= 2) return deduped;

  const simplified = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i += 1) {
    const prev = simplified[simplified.length - 1];
    const curr = deduped[i];
    const next = deduped[i + 1];
    const sameX = Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5;
    const sameY = Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5;
    if (!sameX && !sameY) {
      simplified.push(curr);
    }
  }
  simplified.push(deduped[deduped.length - 1]);
  return simplified;
}

export function roundedOrthogonalPath(rawPts, radius = 6) {
  const pts = simplifyOrthogonalPoints(rawPts);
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

/**
 * Returns the exact middle coordinate of the given edge ('top' | 'right' | 'bottom' | 'left').
 */
export function getAnchorPoint(rect, side, pad = 0) {
  if (side === 'top') return { x: rect.cx, y: rect.top - pad };
  if (side === 'bottom') return { x: rect.cx, y: rect.bottom + pad };
  if (side === 'left') return { x: rect.left - pad, y: rect.cy };
  return { x: rect.right + pad, y: rect.cy };
}

/**
 * Selects the optimal middle-of-edge sourceSide & targetSide for a flow edge.
 */
function selectOrthogonalSides(edge, rA, rB, graphCtx = {}) {
  if (edge.from && edge.from === edge.to) {
    return { sourceSide: 'right', targetSide: 'top' };
  }

  const direction = (graphCtx.direction || 'TD').toUpperCase();
  const isHorizontal = direction === 'LR' || direction === 'RL';
  const outList = graphCtx.outEdgesByNode?.get(edge.from) || [];
  const inList = graphCtx.inEdgesByNode?.get(edge.to) || [];
  const allRects = graphCtx.nodeRects;
  const hasOppositeEdge = graphCtx.edgePairs?.has(`${edge.to}:::${edge.from}`) || false;

  const dx = rB.cx - rA.cx;
  const dy = rB.cy - rA.cy;
  const isDiamondA = rA.shape === 'diamond';
  const isBranchingA = isDiamondA || outList.length >= 2;

  if (!isHorizontal) {
    // 1. Target is below source (standard forward TD flow)
    if (rB.top >= rA.bottom - 6) {
      let sourceSide = 'bottom';
      if (isBranchingA) {
        if (dx < -16 && rB.cx <= rA.left - 8) sourceSide = 'left';
        else if (dx > 16 && rB.cx >= rA.right + 8) sourceSide = 'right';
        else sourceSide = 'bottom';
      } else if (
        Math.abs(dx) > Math.max(140, (rB.top - rA.bottom) * 2.2) &&
        (rB.cx <= rA.left - 24 || rB.cx >= rA.right + 24)
      ) {
        sourceSide = dx > 0 ? 'right' : 'left';
      }

      let targetSide = 'top';
      // If merging into a node from far off-side while another node sits directly above target's top
      if (inList.length >= 2 && allRects && rB.top - rA.bottom > 90) {
        const hasCenteredParentAbove = inList.some((other) => {
          if (other === edge || other.from === edge.from) return false;
          const oRect = allRects.get(other.from);
          return (
            oRect &&
            oRect.bottom <= rB.top + 4 &&
            oRect.bottom > rA.bottom &&
            Math.abs(oRect.cx - rB.cx) < 28
          );
        });
        if (hasCenteredParentAbove) {
          if (rA.cx >= rB.right + 24) targetSide = 'right';
          else if (rA.cx <= rB.left - 24) targetSide = 'left';
        }
      }

      return { sourceSide, targetSide };
    }

    // 2. Target is above source (retry / loop-back edge or node placed above)
    if (rB.bottom <= rA.top + 6) {
      let verticallyBlocked = hasOppositeEdge;
      if (!verticallyBlocked && inList.length > 0 && (graphCtx.inEdgesByNode?.get(edge.from)?.length || 0) > 0) {
        const incomingToA = graphCtx.inEdgesByNode.get(edge.from) || [];
        if (
          incomingToA.some((inc) => {
            const pRect = allRects?.get(inc.from);
            return pRect && pRect.bottom <= rA.top + 6;
          }) &&
          Math.abs(dx) < (rA.w + rB.w) * 0.65
        ) {
          verticallyBlocked = true;
        }
      }
      if (!verticallyBlocked && allRects) {
        const minX = Math.min(rA.cx, rB.cx) - 24;
        const maxX = Math.max(rA.cx, rB.cx) + 24;
        allRects.forEach((rect, nid) => {
          if (nid === edge.from || nid === edge.to) return;
          if (rect.cy > rB.cy && rect.cy < rA.cy && rect.right >= minX && rect.left <= maxX) {
            verticallyBlocked = true;
          }
        });
      }

      if (verticallyBlocked) {
        if (dx < -28) return { sourceSide: 'left', targetSide: 'left' };
        if (dx > 28) return { sourceSide: 'right', targetSide: 'right' };
        const rightUsed = outList.some((oe) => {
          if (oe === edge) return false;
          const tr = allRects?.get(oe.to);
          return tr && tr.cx > rA.right;
        });
        const laneSide = rightUsed ? 'left' : 'right';
        return { sourceSide: laneSide, targetSide: laneSide };
      }

      if (isBranchingA && dx < -16 && rB.cx <= rA.left - 8) {
        return { sourceSide: 'left', targetSide: 'bottom' };
      }
      if (isBranchingA && dx > 16 && rB.cx >= rA.right + 8) {
        return { sourceSide: 'right', targetSide: 'bottom' };
      }
      return { sourceSide: 'top', targetSide: 'bottom' };
    }

    // 3. Same horizontal band
    return dx >= 0
      ? { sourceSide: 'right', targetSide: 'left' }
      : { sourceSide: 'left', targetSide: 'right' };
  }

  // Horizontal layout (LR / RL)
  if (rB.left >= rA.right - 6) {
    if (isBranchingA) {
      if (dy < -16 && rB.cy <= rA.top - 8) return { sourceSide: 'top', targetSide: 'left' };
      if (dy > 16 && rB.cy >= rA.bottom + 8) return { sourceSide: 'bottom', targetSide: 'left' };
    }
    return { sourceSide: 'right', targetSide: 'left' };
  }

  if (rB.right <= rA.left + 6) {
    if (direction === 'RL') {
      if (isBranchingA) {
        if (dy < -16 && rB.cy <= rA.top - 8) return { sourceSide: 'top', targetSide: 'right' };
        if (dy > 16 && rB.cy >= rA.bottom + 8) return { sourceSide: 'bottom', targetSide: 'right' };
      }
      return { sourceSide: 'left', targetSide: 'right' };
    }

    // Back-edge in LR
    if (hasOppositeEdge || Math.abs(dy) < (rA.h + rB.h) * 0.65) {
      const laneSide = dy < 0 ? 'top' : 'bottom';
      return { sourceSide: laneSide, targetSide: laneSide };
    }
    return { sourceSide: 'left', targetSide: 'right' };
  }

  return dy >= 0
    ? { sourceSide: 'bottom', targetSide: 'top' }
    : { sourceSide: 'top', targetSide: 'bottom' };
}

/**
 * Computes a strictly orthogonal (horizontal/vertical) connector path between the exact
 * edge midpoints of `rectA` and `rectB`.
 */
export function computeOrthogonalFlowEdge(rectA, rectB, options = {}) {
  const {
    hasArrow = true,
    sourceSide: explicitSourceSide = null,
    targetSide: explicitTargetSide = null,
    edge = {},
    graphCtx = {},
  } = options;

  const STUB = 22;
  const arrowGap = hasArrow ? 4 : 0;

  // Self-loop
  if (edge.from && edge.from === edge.to) {
    const s = getAnchorPoint(rectA, 'right', 0);
    const t = getAnchorPoint(rectA, 'top', arrowGap);
    const outX = rectA.right + 28;
    const outY = rectA.top - 24;
    const pts = [s, { x: outX, y: s.y }, { x: outX, y: outY }, { x: t.x, y: outY }, t];
    return {
      d: roundedOrthogonalPath(pts, 6),
      midX: outX,
      midY: (s.y + outY) / 2,
      sourceSide: 'right',
      targetSide: 'top',
    };
  }

  const chosen =
    explicitSourceSide && explicitTargetSide
      ? { sourceSide: explicitSourceSide, targetSide: explicitTargetSide }
      : selectOrthogonalSides(edge, rectA, rectB, graphCtx);

  const { sourceSide, targetSide } = chosen;
  const s = getAnchorPoint(rectA, sourceSide, 0);
  const tEdge = getAnchorPoint(rectB, targetSide, 0);
  const t = getAnchorPoint(rectB, targetSide, arrowGap);
  const allRects = graphCtx.nodeRects;

  let pts = [];
  let midX = (s.x + tEdge.x) / 2;
  let midY = (s.y + tEdge.y) / 2;

  // 1. Same-side outer return lanes (right->right, left->left, top->top, bottom->bottom)
  if (sourceSide === targetSide) {
    if (sourceSide === 'right' || sourceSide === 'left') {
      const minY = Math.min(s.y, t.y) - 8;
      const maxY = Math.max(s.y, t.y) + 8;
      let boundX = sourceSide === 'right' ? Math.max(rectA.right, rectB.right) : Math.min(rectA.left, rectB.left);
      if (allRects) {
        allRects.forEach((r, nid) => {
          if (nid === edge.from || nid === edge.to) return;
          if (r.bottom >= minY && r.top <= maxY) {
            if (sourceSide === 'right' && r.left <= boundX + 36) boundX = Math.max(boundX, r.right);
            if (sourceSide === 'left' && r.right >= boundX - 36) boundX = Math.min(boundX, r.left);
          }
        });
      }
      const laneX = sourceSide === 'right' ? boundX + 34 : boundX - 34;
      pts = [s, { x: laneX, y: s.y }, { x: laneX, y: t.y }, t];
      midX = laneX;
      midY = (s.y + tEdge.y) / 2;
    } else {
      const minX = Math.min(s.x, t.x) - 8;
      const maxX = Math.max(s.x, t.x) + 8;
      let boundY = sourceSide === 'bottom' ? Math.max(rectA.bottom, rectB.bottom) : Math.min(rectA.top, rectB.top);
      if (allRects) {
        allRects.forEach((r, nid) => {
          if (nid === edge.from || nid === edge.to) return;
          if (r.right >= minX && r.left <= maxX) {
            if (sourceSide === 'bottom' && r.top <= boundY + 36) boundY = Math.max(boundY, r.bottom);
            if (sourceSide === 'top' && r.bottom >= boundY - 36) boundY = Math.min(boundY, r.top);
          }
        });
      }
      const laneY = sourceSide === 'bottom' ? boundY + 34 : boundY - 34;
      pts = [s, { x: s.x, y: laneY }, { x: t.x, y: laneY }, t];
      midX = (s.x + tEdge.x) / 2;
      midY = laneY;
    }
  }
  // 2. Opposite vertical sides: bottom -> top
  else if (sourceSide === 'bottom' && targetSide === 'top') {
    if (t.y >= s.y + 6) {
      if (Math.abs(s.x - t.x) < 1.5) {
        pts = [s, { x: s.x, y: t.y }];
        midX = s.x;
        midY = (s.y + tEdge.y) / 2;
      } else {
        let mY = (s.y + tEdge.y) / 2;
        if (allRects) {
          let minClearAboveT = s.y + 10;
          let maxClearBelowS = tEdge.y - 10;
          allRects.forEach((r, nid) => {
            if (nid === edge.from || nid === edge.to) return;
            if (r.bottom > s.y && r.bottom < tEdge.y && t.x >= r.left - 8 && t.x <= r.right + 8) {
              minClearAboveT = Math.max(minClearAboveT, r.bottom);
            }
            if (r.top > s.y && r.top < tEdge.y && s.x >= r.left - 8 && s.x <= r.right + 8) {
              maxClearBelowS = Math.min(maxClearBelowS, r.top);
            }
          });
          if (mY < minClearAboveT && minClearAboveT < tEdge.y - 6) {
            mY = (minClearAboveT + tEdge.y) / 2;
          } else if (mY > maxClearBelowS && maxClearBelowS > s.y + 6) {
            mY = (s.y + maxClearBelowS) / 2;
          }
        }
        pts = [s, { x: s.x, y: mY }, { x: t.x, y: mY }, t];
        midX = (s.x + t.x) / 2;
        midY = mY;
      }
    } else {
      const outY1 = s.y + STUB;
      const outY2 = t.y - STUB;
      const sideX = t.x >= s.x ? Math.max(rectA.right, rectB.right) + STUB : Math.min(rectA.left, rectB.left) - STUB;
      pts = [s, { x: s.x, y: outY1 }, { x: sideX, y: outY1 }, { x: sideX, y: outY2 }, { x: t.x, y: outY2 }, t];
      midX = sideX;
      midY = (outY1 + outY2) / 2;
    }
  }
  // 3. Opposite vertical sides: top -> bottom
  else if (sourceSide === 'top' && targetSide === 'bottom') {
    if (t.y <= s.y - 6) {
      if (Math.abs(s.x - t.x) < 1.5) {
        pts = [s, { x: s.x, y: t.y }];
        midX = s.x;
        midY = (s.y + tEdge.y) / 2;
      } else {
        const mY = (s.y + tEdge.y) / 2;
        pts = [s, { x: s.x, y: mY }, { x: t.x, y: mY }, t];
        midX = (s.x + t.x) / 2;
        midY = mY;
      }
    } else {
      const outY1 = s.y - STUB;
      const outY2 = t.y + STUB;
      const sideX = t.x >= s.x ? Math.max(rectA.right, rectB.right) + STUB : Math.min(rectA.left, rectB.left) - STUB;
      pts = [s, { x: s.x, y: outY1 }, { x: sideX, y: outY1 }, { x: sideX, y: outY2 }, { x: t.x, y: outY2 }, t];
      midX = sideX;
      midY = (outY1 + outY2) / 2;
    }
  }
  // 4. Opposite horizontal sides: right -> left
  else if (sourceSide === 'right' && targetSide === 'left') {
    if (t.x >= s.x + 6) {
      if (Math.abs(s.y - t.y) < 1.5) {
        pts = [s, { x: t.x, y: s.y }];
        midX = (s.x + tEdge.x) / 2;
        midY = s.y;
      } else {
        const mX = (s.x + tEdge.x) / 2;
        pts = [s, { x: mX, y: s.y }, { x: mX, y: t.y }, t];
        midX = mX;
        midY = (s.y + t.y) / 2;
      }
    } else {
      const outX1 = s.x + STUB;
      const outX2 = t.x - STUB;
      const sideY = t.y >= s.y ? Math.max(rectA.bottom, rectB.bottom) + STUB : Math.min(rectA.top, rectB.top) - STUB;
      pts = [s, { x: outX1, y: s.y }, { x: outX1, y: sideY }, { x: outX2, y: sideY }, { x: outX2, y: t.y }, t];
      midX = (outX1 + outX2) / 2;
      midY = sideY;
    }
  }
  // 5. Opposite horizontal sides: left -> right
  else if (sourceSide === 'left' && targetSide === 'right') {
    if (t.x <= s.x - 6) {
      if (Math.abs(s.y - t.y) < 1.5) {
        pts = [s, { x: t.x, y: s.y }];
        midX = (s.x + tEdge.x) / 2;
        midY = s.y;
      } else {
        const mX = (s.x + tEdge.x) / 2;
        pts = [s, { x: mX, y: s.y }, { x: mX, y: t.y }, t];
        midX = mX;
        midY = (s.y + t.y) / 2;
      }
    } else {
      const outX1 = s.x - STUB;
      const outX2 = t.x + STUB;
      const sideY = t.y >= s.y ? Math.max(rectA.bottom, rectB.bottom) + STUB : Math.min(rectA.top, rectB.top) - STUB;
      pts = [s, { x: outX1, y: s.y }, { x: outX1, y: sideY }, { x: outX2, y: sideY }, { x: outX2, y: t.y }, t];
      midX = (outX1 + outX2) / 2;
      midY = sideY;
    }
  }
  // 6. Perpendicular L-bends: horizontal exit (left/right) -> vertical entry (top/bottom)
  else if ((sourceSide === 'left' || sourceSide === 'right') && (targetSide === 'top' || targetSide === 'bottom')) {
    const outHorizOk = sourceSide === 'left' ? t.x <= s.x - 8 : t.x >= s.x + 8;
    const inVertOk = targetSide === 'top' ? t.y >= s.y + 8 : t.y <= s.y - 8;

    if (outHorizOk && inVertOk) {
      pts = [s, { x: t.x, y: s.y }, t];
      midX = t.x;
      if (targetSide === 'top' && tEdge.y - rectA.bottom >= 22) {
        midY = (Math.max(s.y, rectA.bottom) + tEdge.y) / 2;
      } else if (targetSide === 'bottom' && rectA.top - tEdge.y >= 22) {
        midY = (Math.min(s.y, rectA.top) + tEdge.y) / 2;
      } else {
        midY = (s.y + tEdge.y) / 2;
      }
    } else {
      const outX = sourceSide === 'left' ? Math.min(s.x - STUB, t.x) : Math.max(s.x + STUB, t.x);
      const mY =
        targetSide === 'top'
          ? Math.max(rectA.bottom + 14, (rectA.bottom + tEdge.y) / 2)
          : Math.min(rectA.top - 14, (rectA.top + tEdge.y) / 2);
      pts = [s, { x: outX, y: s.y }, { x: outX, y: mY }, { x: t.x, y: mY }, t];
      midX = (outX + t.x) / 2;
      midY = mY;
    }
  }
  // 7. Perpendicular L-bends: vertical exit (top/bottom) -> horizontal entry (left/right)
  else {
    const outVertOk = sourceSide === 'top' ? t.y <= s.y - 8 : t.y >= s.y + 8;
    const inHorizOk = targetSide === 'left' ? t.x >= s.x + 8 : t.x <= s.x - 8;

    if (outVertOk && inHorizOk) {
      pts = [s, { x: s.x, y: t.y }, t];
      midY = t.y;
      if (targetSide === 'left' && tEdge.x - rectA.right >= 22) {
        midX = (Math.max(s.x, rectA.right) + tEdge.x) / 2;
      } else if (targetSide === 'right' && rectA.left - tEdge.x >= 22) {
        midX = (Math.min(s.x, rectA.left) + tEdge.x) / 2;
      } else {
        midX = (s.x + tEdge.x) / 2;
      }
    } else {
      const outY = sourceSide === 'top' ? Math.min(s.y - STUB, t.y) : Math.max(s.y + STUB, t.y);
      const mX =
        targetSide === 'left'
          ? Math.max(rectA.right + 14, (rectA.right + tEdge.x) / 2)
          : Math.min(rectA.left - 14, (rectA.left + tEdge.x) / 2);
      pts = [s, { x: s.x, y: outY }, { x: mX, y: outY }, { x: mX, y: t.y }, t];
      midX = mX;
      midY = (outY + t.y) / 2;
    }
  }

  return {
    d: roundedOrthogonalPath(pts, 6),
    midX,
    midY,
    sourceSide,
    targetSide,
  };
}

/**
 * Fallback helper: extracts `from` and `to` node IDs from Mermaid's `data-id` / `id` attribute
 * (`L_<from>_<to>_<idx>` or `L-<from>-<to>-<idx>`) when complex AI syntax expands into extra SVG edges.
 */
function inferEndpointsFromDomId(pathEl, nodeRects) {
  const rawId = pathEl.getAttribute('data-id') || pathEl.getAttribute('id') || '';
  if (!rawId) return null;
  const stripped = rawId.replace(/^(?:L_|L-|flowchart-)/, '').replace(/[_-]\d+$/, '');
  if (!stripped) return null;

  const knownIds = Array.from(nodeRects.keys()).sort((a, b) => b.length - a.length);
  for (const fromId of knownIds) {
    if (stripped.startsWith(`${fromId}_`) || stripped.startsWith(`${fromId}-`)) {
      const rest = stripped.slice(fromId.length + 1);
      if (nodeRects.has(rest)) {
        return { from: fromId, to: rest };
      }
    }
  }
  return null;
}

/**
 * Applies node positions (`nodePositions = { [id]: { dx, dy } }`) AND routes EVERY flow edge
 * as a clean orthogonal middle-of-edge connector (on initial render, AI diagrams, example diagrams, and live drags).
 */
export function applyFlowPositionsToDOM(paperEl, code, nodePositions = {}) {
  if (!paperEl) return;
  const parsed = parseFlowchartDSL(code || '');
  const parsedNodeShapes = new Map(parsed.nodes.map((n) => [n.id, n.shape]));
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
    const domShape = g.getAttribute('data-node-shape');
    const shape =
      domShape ||
      parsedNodeShapes.get(id) ||
      (g.querySelector(':scope > polygon') ? 'diamond' : 'rect');

    const off = nodePositions?.[id] || { dx: 0, dy: 0 };
    const cx = baseX + (off.dx || 0);
    const cy = baseY + (off.dy || 0);

    g.setAttribute('transform', `translate(${cx}, ${cy})`);
    nodeRects.set(id, {
      id,
      cx,
      cy,
      left: cx + bx,
      right: cx + bx + bw,
      top: cy + by,
      bottom: cy + by + bh,
      w: bw,
      h: bh,
      shape,
    });
  });

  const edgePaths = Array.from(
    paperEl.querySelectorAll('path[data-component-type="flow-edge"]:not(.seq-hitbox)')
  );
  const edgeHitboxes = Array.from(
    paperEl.querySelectorAll('path.seq-hitbox[data-component-type="flow-edge"]')
  );
  const edgeLabels = Array.from(paperEl.querySelectorAll('g.edgeLabel'));

  // Build resolved edge list across all rendered SVG paths
  const resolvedEdges = edgePaths.map((pathEl, idx) => {
    const dslEdge = parsed.edges[idx];
    let from = dslEdge?.from;
    let to = dslEdge?.to;
    if (!from || !to || !nodeRects.has(from) || !nodeRects.has(to)) {
      const inferred = inferEndpointsFromDomId(pathEl, nodeRects);
      if (inferred) {
        from = inferred.from;
        to = inferred.to;
      }
    }
    const markerEnd = pathEl.getAttribute('marker-end');
    const hasArrow = dslEdge ? dslEdge.arrowType !== '---' : Boolean(markerEnd && markerEnd !== 'none');
    const pathId = pathEl.getAttribute('id') || pathEl.getAttribute('data-id');
    const labelG =
      (pathId && edgeLabels.find((lg) => lg.querySelector(`[data-id="${pathId}"]`))) ||
      edgeLabels[idx];
    const labelText = dslEdge?.label || labelG?.textContent?.trim() || '';

    return {
      idx,
      pathEl,
      hitbox: edgeHitboxes[idx],
      labelG,
      addBtn: paperEl.querySelector(`g.flow-edge-add-btn[data-edge-add-index="${idx}"]`),
      from,
      to,
      hasArrow,
      label: labelText,
    };
  });

  const outEdgesByNode = new Map();
  const inEdgesByNode = new Map();
  const edgePairs = new Set();

  resolvedEdges.forEach((re) => {
    if (!re.from || !re.to) return;
    if (!outEdgesByNode.has(re.from)) outEdgesByNode.set(re.from, []);
    outEdgesByNode.get(re.from).push(re);
    if (!inEdgesByNode.has(re.to)) inEdgesByNode.set(re.to, []);
    inEdgesByNode.get(re.to).push(re);
    edgePairs.add(`${re.from}:::${re.to}`);
  });

  const graphCtx = {
    direction: parsed.direction || 'TD',
    nodeRects,
    outEdgesByNode,
    inEdgesByNode,
    edgePairs,
  };

  resolvedEdges.forEach((re) => {
    const rA = re.from ? nodeRects.get(re.from) : null;
    const rB = re.to ? nodeRects.get(re.to) : null;
    if (!rA || !rB) return;

    const { d, midX, midY } = computeOrthogonalFlowEdge(rA, rB, {
      hasArrow: re.hasArrow,
      edge: re,
      graphCtx,
    });

    re.pathEl.setAttribute('d', d);
    if (re.hitbox) re.hitbox.setAttribute('d', d);
    if (re.labelG) {
      re.labelG.setAttribute('transform', `translate(${midX}, ${midY})`);
    }
    if (re.addBtn) {
      let bx = midX;
      let by = midY;
      if (re.label && typeof re.pathEl.getTotalLength === 'function') {
        try {
          const len = re.pathEl.getTotalLength();
          if (len > 30) {
            const pt = re.pathEl.getPointAtLength(len * 0.28);
            bx = pt.x;
            by = pt.y;
          } else {
            by = midY - 18;
          }
        } catch (_) {
          by = midY - 18;
        }
      }
      re.addBtn.setAttribute('transform', `translate(${bx}, ${by})`);
    }
  });
}

/**
 * Applies user-dragged note offsets in Sequence Diagram mode.
 */
export function applySequencePositionsToDOM(paperEl, seqPositions = {}) {
  if (!paperEl || !seqPositions) return;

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

// Helper to post-process flowchart SVG for interactivity, middle-of-edge handles, and orthogonal edges
function postProcessFlowchart(paperEl, code, isPreview = false, nodePositions = {}) {
  const parsed = parseFlowchartDSL(code);
  const parsedNodeMap = new Map(parsed.nodes.map((n) => [n.id, n]));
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
      const dslNode = parsedNodeMap.get(nodeId);
      const detectedShape =
        dslNode?.shape || (g.querySelector(':scope > polygon') ? 'diamond' : 'rect');

      g.setAttribute('data-component-type', 'flow-node');
      g.setAttribute('data-component-id', nodeId);
      g.setAttribute('data-node-shape', detectedShape);
      g.classList.add('seq-selectable');

      const baseTf = parseTranslate(g.getAttribute('transform'));
      g.setAttribute('data-base-x', String(baseTf.x));
      g.setAttribute('data-base-y', String(baseTf.y));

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

      if (fo) {
        try {
          const r = spanEl.getBoundingClientRect();
          const innerLabelG = labelG.querySelector('g.label');
          if (r.width > 0 && r.height > 0) {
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
    const pathId = pathEl.getAttribute('id') || pathEl.getAttribute('data-id');
    const matchedLabelG =
      (pathId && edgeLabels.find((lg) => lg.querySelector(`[data-id="${pathId}"]`))) ||
      edgeLabels[idx];

    pathEl.setAttribute('data-component-type', 'flow-edge');
    pathEl.setAttribute('data-component-index', String(idx));
    pathEl.classList.add('seq-selectable');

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

    if (!isPreview) {
      const addBtn = document.createElementNS(SVG_NS, 'g');
      addBtn.setAttribute('class', 'flow-edge-add-btn');
      addBtn.setAttribute('data-edge-add-index', String(idx));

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
  });

  // Always apply orthogonal middle-of-edge routing (including initial AI & example renders)
  applyFlowPositionsToDOM(paperEl, code, nodePositions);

  // Expand SVG viewBox if any orthogonal return lane extends outside initial Mermaid viewBox
  const svgEl = paperEl.querySelector('svg');
  if (svgEl && (!nodePositions || Object.keys(nodePositions).length === 0)) {
    try {
      const bb = svgEl.getBBox();
      if (bb && bb.width > 0 && bb.height > 0) {
        const pad = 16;
        const vx = Math.floor(bb.x - pad);
        const vy = Math.floor(bb.y - pad);
        const vw = Math.ceil(bb.width + pad * 2);
        const vh = Math.ceil(bb.height + pad * 2);
        svgEl.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
        svgEl.style.width = `${vw}px`;
        svgEl.style.height = `${vh}px`;
      }
    } catch (_) {}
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

    const noteGroups = Array.from(paperEl.querySelectorAll('g.note'));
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
