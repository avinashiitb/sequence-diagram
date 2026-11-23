import React, { useState, useEffect } from 'react';
import {
  FLOW_SHAPES,
  FLOW_ADD_ITEMS,
  FLOW_ARROWS,
  FLOW_COLOR_PRESETS,
  FLOW_LINE_COLORS,
} from '../utils/flowSync';
import { palette, kindChip, FONT, MONO } from '../theme/flowTheme';

function toHexColor(colorStr, fallback = '#2f6bd6') {
  if (!colorStr) return fallback;
  const c = colorStr.trim();
  if (/^#([0-9a-f]{6})$/i.test(c)) return c;
  if (/^#([0-9a-f]{3})$/i.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  }
  return fallback;
}

export const shell = (P) => ({
  position: 'absolute',
  right: 12,
  top: 12,
  width: 312,
  maxHeight: 'calc(100% - 88px)',
  overflow: 'auto',
  zIndex: 20,
  background: P.surface,
  borderRadius: 12,
  boxShadow: P.shadowLg,
  display: 'flex',
  flexDirection: 'column',
  fontFamily: FONT,
  color: P.ink,
});

export const field = (P, extra) => ({
  height: 30,
  padding: '0 8px',
  border: `1px solid ${P.border}`,
  borderRadius: 7,
  background: P.field,
  outline: 'none',
  font: `500 12.5px ${MONO}`,
  color: P.ink,
  width: '100%',
  boxSizing: 'border-box',
  ...extra,
});

export const Label = ({ P, children }) => (
  <span style={{ fontSize: 11, color: P.subtle }}>{children}</span>
);

export const focus = (P) => ({
  onFocus: (e) => {
    e.target.style.borderColor = P.accent;
  },
  onBlur: (e) => {
    e.target.style.borderColor = P.border;
  },
});

export const Header = ({ P, chip, title, onClose }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '12px 12px 12px 14px',
      borderBottom: `1px solid ${P.divider}`,
    }}
  >
    {chip}
    <div style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{title}</div>
    <button
      type="button"
      onClick={onClose}
      aria-label="Close"
      style={{
        width: 26,
        height: 26,
        border: 0,
        borderRadius: 6,
        background: 'transparent',
        color: P.subtle,
        cursor: 'pointer',
        fontSize: 16,
        display: 'grid',
        placeItems: 'center',
      }}
    >
      ×
    </button>
  </div>
);

export const DeleteBtn = ({ P, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    style={{
      height: 32,
      border: `1px solid ${P.dangerBorder}`,
      borderRadius: 8,
      background: P.surface,
      color: P.danger,
      fontSize: 12.5,
      fontWeight: 500,
      cursor: 'pointer',
      fontFamily: FONT,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      transition: 'background 0.15s ease',
    }}
    onMouseEnter={(e) => {
      e.currentTarget.style.background = P.dangerSoft;
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.background = P.surface;
    }}
  >
    {children}
  </button>
);

export function FlowPropertiesPanel({
  theme = 'light',
  selectedItem,
  nodes = [],
  onUpdateNode,
  onDeleteNode,
  onUpdateEdge,
  onDeleteEdge,
  onAddEdge,
  onCreateConnectedNode,
  onInsertNodeOnEdge,
  onClose,
}) {
  const P = palette(theme);
  const { type, data } = selectedItem || {};

  // Node ID uses blur/enter commit so renaming an ID doesn't partially rename mid-word
  const [nodeIdDraft, setNodeIdDraft] = useState('');
  const [nodeLabelDraft, setNodeLabelDraft] = useState('');
  const [connectTarget, setConnectTarget] = useState('');
  const [connectLabel, setConnectLabel] = useState('');

  // Edge label draft synced per selected edge index, with live onChange commit
  const [edgeLabelDraft, setEdgeLabelDraft] = useState('');

  const selNodeId = type === 'flow-node' ? data?.id : null;
  const selEdgeIndex = type === 'flow-edge' ? data?.index : null;

  useEffect(() => {
    if (selNodeId != null && data) {
      setNodeIdDraft(data.id || '');
      setNodeLabelDraft(data.label || '');
      setConnectTarget('');
      setConnectLabel('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selNodeId]);

  useEffect(() => {
    if (selEdgeIndex != null && data) {
      setEdgeLabelDraft(data.label || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selEdgeIndex]);

  if (!selectedItem || !data) return null;

  /* ── FLOW NODE PANEL ── */
  if (type === 'flow-node') {
    const nodeShape = data.shape || 'rect';
    const nodeBg = data.styles?.bg || data.styles?.fill || '#eff6ff';
    const nodeBorder = data.styles?.border || data.styles?.stroke || '#3b82f6';
    const nodeTextColor = data.styles?.color || '#1e40af';

    const shpInfo = FLOW_SHAPES.find((s) => s.key === nodeShape) || FLOW_SHAPES[0];
    const chip = (
      <div
        style={{
          width: 24,
          height: 24,
          borderRadius: 6,
          display: 'grid',
          placeItems: 'center',
          font: `600 11px ${MONO}`,
          ...kindChip(shpInfo.hue || 255, theme),
        }}
      >
        {shpInfo.letter || 'S'}
      </div>
    );

    const commitNodeId = () => {
      const cleanId = nodeIdDraft.trim().replace(/[^\w-]/g, '');
      if (cleanId && cleanId !== data.id) {
        onUpdateNode(data.id, {
          id: cleanId,
          label: nodeLabelDraft || data.label || cleanId,
          shape: nodeShape,
          styles: { bg: nodeBg, border: nodeBorder, color: nodeTextColor },
        });
      } else {
        setNodeIdDraft(data.id);
      }
    };

    const handleConnect = (e) => {
      e.preventDefault();
      if (!connectTarget) return;
      onAddEdge({
        from: data.id,
        to: connectTarget,
        label: connectLabel.trim(),
        arrowType: '-->',
      });
      setConnectTarget('');
      setConnectLabel('');
    };

    return (
      <div style={shell(P)} onMouseDown={(e) => e.stopPropagation()}>
        <Header P={P} chip={chip} title={shpInfo.label || 'Step'} onClose={onClose} />
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.2fr)', gap: 8 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <Label P={P}>Node ID</Label>
              <input
                value={nodeIdDraft}
                onChange={(e) => setNodeIdDraft(e.target.value)}
                onBlur={commitNodeId}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                placeholder="e.g. AuthCheck"
                style={field(P)}
                {...focus(P)}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <Label P={P}>Label</Label>
              <input
                value={nodeLabelDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setNodeLabelDraft(val);
                  onUpdateNode(data.id, {
                    id: data.id,
                    label: val || data.id,
                    shape: nodeShape,
                    styles: { bg: nodeBg, border: nodeBorder, color: nodeTextColor },
                  });
                }}
                placeholder="e.g. Is Authenticated?"
                style={field(P, { font: `500 12.5px ${FONT}` })}
                {...focus(P)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Shape</Label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4 }}>
              {FLOW_SHAPES.map((shp) => {
                const on = nodeShape === shp.key;
                return (
                  <button
                    key={shp.key}
                    type="button"
                    onClick={() =>
                      onUpdateNode(data.id, {
                        id: data.id,
                        label: nodeLabelDraft || data.label || data.id,
                        shape: shp.key,
                        styles: { bg: nodeBg, border: nodeBorder, color: nodeTextColor },
                      })
                    }
                    style={{
                      height: 31,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '0 8px',
                      borderRadius: 7,
                      border: `1px solid ${on ? P.accent : P.border}`,
                      background: on ? P.accentSoft : P.surface,
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontFamily: FONT,
                    }}
                  >
                    <span style={{ font: `600 11px ${MONO}`, color: P.accent }}>
                      {shp.open}…{shp.close}
                    </span>
                    <span
                      style={{
                        fontSize: 11.5,
                        color: on ? P.accent : P.ink,
                        fontWeight: on ? 600 : 400,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {shp.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Color theme</Label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6 }}>
              {FLOW_COLOR_PRESETS.map((p) => {
                const isSelected =
                  nodeBg.toLowerCase() === p.bg.toLowerCase() &&
                  nodeBorder.toLowerCase() === p.border.toLowerCase();
                return (
                  <button
                    key={p.name}
                    type="button"
                    title={p.name}
                    onClick={() =>
                      onUpdateNode(data.id, {
                        id: data.id,
                        label: nodeLabelDraft || data.label || data.id,
                        shape: nodeShape,
                        styles: { bg: p.bg, border: p.border, color: p.color },
                      })
                    }
                    style={{
                      height: 24,
                      borderRadius: 6,
                      background: p.bg,
                      border: `2px solid ${isSelected ? P.accent : p.border}`,
                      boxShadow: isSelected
                        ? `0 0 0 2px ${P.surface}, 0 0 0 3.5px ${P.accent}`
                        : 'none',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Custom colors</Label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {[
                [
                  'Fill',
                  nodeBg,
                  (v) =>
                    onUpdateNode(data.id, {
                      id: data.id,
                      label: nodeLabelDraft || data.label || data.id,
                      shape: nodeShape,
                      styles: { bg: v, border: nodeBorder, color: nodeTextColor },
                    }),
                ],
                [
                  'Border',
                  nodeBorder,
                  (v) =>
                    onUpdateNode(data.id, {
                      id: data.id,
                      label: nodeLabelDraft || data.label || data.id,
                      shape: nodeShape,
                      styles: { bg: nodeBg, border: v, color: nodeTextColor },
                    }),
                ],
                [
                  'Text',
                  nodeTextColor,
                  (v) =>
                    onUpdateNode(data.id, {
                      id: data.id,
                      label: nodeLabelDraft || data.label || data.id,
                      shape: nodeShape,
                      styles: { bg: nodeBg, border: nodeBorder, color: v },
                    }),
                ],
              ].map(([lbl, val, setter]) => (
                <div
                  key={lbl}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '3px 7px',
                    border: `1px solid ${P.border}`,
                    borderRadius: 7,
                    background: P.field,
                  }}
                >
                  <input
                    type="color"
                    value={toHexColor(val)}
                    onChange={(e) => setter(e.target.value)}
                    style={{
                      width: 20,
                      height: 20,
                      border: 'none',
                      padding: 0,
                      background: 'transparent',
                      cursor: 'pointer',
                      borderRadius: 4,
                    }}
                  />
                  <span style={{ fontSize: 11, color: P.subtle }}>{lbl}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Label P={P}>Add or connect next flow</Label>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {FLOW_ADD_ITEMS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={`Add new ${item.label} connected from ${data.id}`}
                  onClick={() =>
                    onCreateConnectedNode?.({
                      sourceId: data.id,
                      shapeKey: item.key,
                      branchLabel: connectLabel.trim(),
                    })
                  }
                  style={{
                    height: 26,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '0 7px 0 5px',
                    border: `1px solid ${P.border}`,
                    borderRadius: 6,
                    background: P.surface,
                    color: P.text,
                    fontSize: 11.5,
                    cursor: 'pointer',
                    fontFamily: FONT,
                  }}
                >
                  <span
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 4,
                      display: 'grid',
                      placeItems: 'center',
                      font: `600 9.5px ${MONO}`,
                      ...kindChip(item.hue, theme),
                    }}
                  >
                    {item.letter}
                  </span>
                  +{item.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
              <select
                value={connectTarget}
                onChange={(e) => setConnectTarget(e.target.value)}
                style={{ ...field(P, { font: `500 12px ${FONT}` }), cursor: 'pointer' }}
              >
                <option value="">Or link to existing node…</option>
                {nodes
                  .filter((n) => n.id !== data.id)
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label || n.id} ({n.id})
                    </option>
                  ))}
              </select>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  value={connectLabel}
                  onChange={(e) => setConnectLabel(e.target.value)}
                  placeholder="Branch label (e.g. Yes / No)"
                  style={field(P, { flex: 1, font: `500 12px ${FONT}` })}
                  {...focus(P)}
                />
                <button
                  type="button"
                  onClick={handleConnect}
                  disabled={!connectTarget}
                  style={{
                    height: 30,
                    padding: '0 12px',
                    border: 0,
                    borderRadius: 7,
                    background: connectTarget ? P.accent : P.seg,
                    color: connectTarget ? '#ffffff' : P.faint,
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: connectTarget ? 'pointer' : 'not-allowed',
                    fontFamily: FONT,
                    flex: 'none',
                  }}
                >
                  Connect
                </button>
              </div>
            </div>
          </div>

          <DeleteBtn P={P} onClick={() => onDeleteNode(data.id)}>
            Delete node
          </DeleteBtn>
        </div>
      </div>
    );
  }

  /* ── FLOW EDGE PANEL ── */
  if (type === 'flow-edge') {
    const edgeArrow = data.arrowType || '-->';
    const edgeRouting = data.routing || 'stepAfter';
    const currentLineColor = data.styles?.color || data.styles?.stroke || '';
    const currentLabelColor = data.styles?.labelcolor || currentLineColor || '';

    const chip = (
      <div
        style={{
          width: 24,
          height: 24,
          borderRadius: 6,
          display: 'grid',
          placeItems: 'center',
          font: `600 12px ${MONO}`,
          ...kindChip(200, theme),
        }}
      >
        →
      </div>
    );

    const defaultStrokePreview = theme === 'dark' ? '#77746d' : '#8c877e';

    return (
      <div style={shell(P)} onMouseDown={(e) => e.stopPropagation()}>
        <Header P={P} chip={chip} title="Connection / Branch" onClose={onClose} />
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: 10,
              borderRadius: 8,
              background: P.hover,
            }}
          >
            <div
              style={{
                flex: 1,
                minWidth: 0,
                font: `600 12.5px ${MONO}`,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {data.from}{' '}
              <span style={{ color: currentLineColor || P.accent }}>
                {edgeArrow}
                {edgeLabelDraft.trim() ? `|${edgeLabelDraft.trim()}|` : ''}
              </span>{' '}
              {data.to}
            </div>
            <button
              type="button"
              onClick={() => onUpdateEdge(data.index, { from: data.to, to: data.from })}
              title="Swap direction"
              style={{
                height: 28,
                padding: '0 9px',
                border: `1px solid ${P.border}`,
                borderRadius: 6,
                background: P.surface,
                cursor: 'pointer',
                fontSize: 12,
                color: P.text,
                fontFamily: FONT,
                flex: 'none',
              }}
            >
              ⇄ Swap
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <Label P={P}>From</Label>
              <select
                value={data.from}
                onChange={(e) => onUpdateEdge(data.index, { from: e.target.value })}
                style={field(P, { font: `500 11.5px ${MONO}`, cursor: 'pointer' })}
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.id}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <Label P={P}>To</Label>
              <select
                value={data.to}
                onChange={(e) => onUpdateEdge(data.index, { to: e.target.value })}
                style={field(P, { font: `500 11.5px ${MONO}`, cursor: 'pointer' })}
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.id}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Branch Label / Condition */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Branch label / condition</Label>
            <input
              value={edgeLabelDraft}
              onChange={(e) => {
                const next = e.target.value.replace(/[|\n\r]/g, '');
                setEdgeLabelDraft(next);
                onUpdateEdge(data.index, { label: next });
              }}
              placeholder="e.g. Yes, No, 200 OK"
              style={field(P, { font: `500 12.5px ${FONT}` })}
              {...focus(P)}
            />
          </div>

          {/* Line Color Presets & Custom Pickers */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Label P={P}>Line color</Label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6 }}>
              {FLOW_LINE_COLORS.map((sw) => {
                const isSelected =
                  (!sw.color && !currentLineColor) ||
                  (sw.color && currentLineColor.toLowerCase() === sw.color.toLowerCase());
                const previewBg = sw.color || defaultStrokePreview;
                return (
                  <button
                    key={sw.name}
                    type="button"
                    title={sw.name}
                    onClick={() =>
                      onUpdateEdge(data.index, {
                        styles: { color: sw.color, ...(sw.color ? {} : { labelcolor: '' }) },
                      })
                    }
                    style={{
                      height: 24,
                      borderRadius: 6,
                      background: previewBg,
                      border: `2px solid ${isSelected ? P.accent : 'transparent'}`,
                      boxShadow: isSelected
                        ? `0 0 0 2px ${P.surface}, 0 0 0 3.5px ${P.accent}`
                        : `inset 0 0 0 1px rgba(0,0,0,0.12)`,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  />
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 8px',
                  border: `1px solid ${P.border}`,
                  borderRadius: 7,
                  background: P.field,
                }}
              >
                <input
                  type="color"
                  value={toHexColor(currentLineColor, defaultStrokePreview)}
                  onChange={(e) =>
                    onUpdateEdge(data.index, { styles: { color: e.target.value } })
                  }
                  style={{
                    width: 20,
                    height: 20,
                    border: 'none',
                    padding: 0,
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                />
                <span style={{ fontSize: 11, color: P.subtle }}>Line</span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 8px',
                  border: `1px solid ${P.border}`,
                  borderRadius: 7,
                  background: P.field,
                }}
              >
                <input
                  type="color"
                  value={toHexColor(currentLabelColor, theme === 'dark' ? '#d6d4cf' : '#3a3834')}
                  onChange={(e) =>
                    onUpdateEdge(data.index, { styles: { labelcolor: e.target.value } })
                  }
                  style={{
                    width: 20,
                    height: 20,
                    border: 'none',
                    padding: 0,
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                />
                <span style={{ fontSize: 11, color: P.subtle }}>Label</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Arrow style</Label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4 }}>
              {FLOW_ARROWS.map((arr) => {
                const on = edgeArrow === arr.key;
                return (
                  <button
                    key={arr.key}
                    type="button"
                    onClick={() => onUpdateEdge(data.index, { arrowType: arr.key })}
                    style={{
                      height: 33,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '0 8px',
                      borderRadius: 7,
                      border: `1px solid ${on ? P.accent : P.border}`,
                      background: on ? P.accentSoft : P.surface,
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontFamily: FONT,
                    }}
                  >
                    <span style={{ width: 28, flex: 'none', font: `600 11.5px ${MONO}`, color: P.accent }}>
                      {arr.key}
                    </span>
                    <span
                      style={{
                        fontSize: 11.5,
                        color: on ? P.accent : P.ink,
                        fontWeight: on ? 600 : 400,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {arr.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Routing</Label>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 2,
                padding: 3,
                background: P.seg,
                borderRadius: 8,
              }}
            >
              {[
                ['stepAfter', 'Orthogonal'],
                ['basis', 'Curved'],
                ['linear', 'Straight'],
              ].map(([k, l]) => {
                const on = edgeRouting === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onUpdateEdge(data.index, { routing: k })}
                    style={{
                      height: 26,
                      border: 0,
                      borderRadius: 6,
                      fontSize: 11.5,
                      fontWeight: 500,
                      cursor: 'pointer',
                      fontFamily: FONT,
                      background: on ? P.surface : 'transparent',
                      color: on ? P.ink : P.muted,
                      boxShadow: on ? P.segOnShadow : 'none',
                    }}
                  >
                    {l}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              paddingTop: 10,
              borderTop: `1px solid ${P.divider}`,
            }}
          >
            <Label P={P}>Add to flow from this edge</Label>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {FLOW_ADD_ITEMS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={`Insert ${item.label} between ${data.from} and ${data.to}`}
                  onClick={() => onInsertNodeOnEdge?.(data.index, item.key)}
                  style={{
                    height: 26,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '0 7px 0 5px',
                    border: `1px solid ${P.border}`,
                    borderRadius: 6,
                    background: P.surface,
                    color: P.text,
                    fontSize: 11.5,
                    cursor: 'pointer',
                    fontFamily: FONT,
                  }}
                >
                  <span
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 4,
                      display: 'grid',
                      placeItems: 'center',
                      font: `600 9.5px ${MONO}`,
                      ...kindChip(item.hue, theme),
                    }}
                  >
                    {item.letter}
                  </span>
                  Insert {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                onCreateConnectedNode?.({
                  sourceId: data.from,
                  shapeKey: 'rect',
                  branchLabel: '',
                })
              }
              style={{
                height: 28,
                padding: '0 10px',
                border: `1px solid ${P.border}`,
                borderRadius: 7,
                background: P.field,
                color: P.accent,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                fontFamily: FONT,
                textAlign: 'left',
              }}
            >
              ↳ Branch new step from {data.from}
            </button>
          </div>

          <DeleteBtn P={P} onClick={() => onDeleteEdge(data.index)}>
            Delete connection
          </DeleteBtn>
        </div>
      </div>
    );
  }

  return null;
}
