import React, { useState, useEffect, useRef } from 'react';
import { palette, kindChip, FONT, MONO } from '../theme/flowTheme';

const hoverBg = (P) => ({
  onMouseEnter: (e) => {
    e.currentTarget.style.background = P.hover;
  },
  onMouseLeave: (e) => {
    e.currentTarget.style.background = 'transparent';
  },
});

const floating = (P) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: 4,
  background: P.surface,
  borderRadius: 10,
  boxShadow: P.shadowSm,
  fontFamily: FONT,
});

export const DIAGRAM_TYPES = {
  sequence: {
    badge: 'SD',
    label: 'Sequence diagram',
    header: 'sequenceDiagram',
    desc: 'Lifelines, actors, activation bars, and synchronous or async messages with notes.',
    kinds: [
      ['P', 255],
      ['A', 155],
      ['D', 320],
      ['N', 75],
    ],
  },
  flow: {
    badge: 'FD',
    label: 'Flow diagram',
    header: 'flowchart TD',
    desc: 'Workflows, process steps, decision diamonds, data stores, and connected branches.',
    kinds: [
      ['S', 255],
      ['◇', 65],
      ['○', 155],
      ['D', 320],
    ],
  },
};

const EXPORTS = [
  ['png', 'ri-image-line', 'Export as Image (.png)'],
  ['svg', 'ri-shape-line', 'Export as Vector (.svg)'],
  ['mmd', 'ri-file-text-line', 'Mermaid (.mmd)'],
  ['ds', 'ri-file-code-line', 'Devscribe (.ds)'],
];

/* ── Top bar: DevScribe breadcrumb · view switch · guide + export ───────── */
export const TopBar = ({
  theme,
  breadcrumbs,
  diagramType,
  onSwitchType,
  viewMode,
  onViewMode,
  syncing,
  issues,
  saveStatus,
  guideOpen,
  onToggleGuide,
  onExport,
  onCopy,
  copied,
}) => {
  const P = palette(theme);
  const [menuOpen, setMenuOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const menuRef = useRef(null);
  const typeRef = useRef(null);

  useEffect(() => {
    if (!menuOpen && !typeOpen) return;
    const h = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
      if (typeRef.current && !typeRef.current.contains(e.target)) setTypeOpen(false);
    };
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [menuOpen, typeOpen]);

  const status =
    saveStatus === 'error'
      ? ['Save failed', P.danger]
      : saveStatus === 'saving'
      ? ['Saving…', P.warn]
      : syncing
      ? ['Syncing…', P.warn]
      : issues
      ? [`${issues} issue${issues > 1 ? 's' : ''}`, P.danger]
      : ['Saved', P.ok];

  const iconBtn = (on) => ({
    width: 28,
    height: 28,
    display: 'grid',
    placeItems: 'center',
    border: `1px solid ${on ? P.accent : P.border}`,
    borderRadius: 8,
    background: on ? P.accentSoft : P.surface,
    color: on ? P.accent : P.text,
    cursor: 'pointer',
    fontSize: 15,
    padding: 0,
  });

  const item = {
    width: '100%',
    height: 34,
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '0 12px',
    border: 0,
    borderRadius: 6,
    background: 'transparent',
    cursor: 'pointer',
    fontSize: 13,
    color: P.ink,
    textAlign: 'left',
    fontFamily: FONT,
    whiteSpace: 'nowrap',
  };

  const normalizedView = viewMode === 'canvas' ? 'diagram' : viewMode;

  return (
    <div
      style={{
        height: 40,
        boxSizing: 'border-box',
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        padding: '0 12px',
        borderBottom: `1px solid ${P.border}`,
        background: P.surface,
        fontFamily: FONT,
      }}
    >
      <nav
        aria-label="file path"
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          minWidth: 0,
          fontSize: 12,
          color: P.subtle,
          whiteSpace: 'nowrap',
          overflow: 'visible',
        }}
      >
        <i className="ri-folder-fill" style={{ marginRight: 7, fontSize: 13, color: P.faint, flex: 'none' }} />
        <div style={{ display: 'flex', alignItems: 'center', minWidth: 0, overflow: 'hidden' }}>
          {breadcrumbs.map((seg, i) => (
            <React.Fragment key={i}>
              {seg.isFile ? (
                <span
                  title={seg.label}
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: P.ink,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {seg.label}
                </span>
              ) : (
                <>
                  <span title={seg.label} style={{ fontWeight: 500 }}>
                    {seg.label}
                  </span>
                  <span style={{ margin: '0 5px', opacity: 0.6, fontSize: 13 }}>›</span>
                </>
              )}
            </React.Fragment>
          ))}
        </div>

        {diagramType && DIAGRAM_TYPES[diagramType] && (
          <div ref={typeRef} style={{ position: 'relative', marginLeft: 8, flex: 'none' }}>
            <button
              type="button"
              onClick={() => setTypeOpen((o) => !o)}
              title={`${DIAGRAM_TYPES[diagramType].label} — click to switch diagram type`}
              style={{
                height: 20,
                padding: '0 6px',
                borderRadius: 5,
                border: typeOpen ? `1px solid ${P.accent}` : '1px solid transparent',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                background: P.seg,
                color: P.muted,
                font: `600 10px ${MONO}`,
                cursor: 'pointer',
              }}
            >
              <span>{DIAGRAM_TYPES[diagramType].badge}</span>
              <span style={{ fontSize: 8, color: P.faint }}>▾</span>
            </button>
            {typeOpen && onSwitchType && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 26,
                  width: 230,
                  padding: 5,
                  background: P.surface,
                  borderRadius: 10,
                  boxShadow: P.shadowLg,
                  zIndex: 60,
                }}
              >
                <div
                  style={{
                    padding: '6px 10px 4px',
                    fontSize: 10.5,
                    fontWeight: 600,
                    letterSpacing: '.07em',
                    textTransform: 'uppercase',
                    color: P.faint,
                  }}
                >
                  Diagram mode
                </div>
                {Object.entries(DIAGRAM_TYPES).map(([k, info]) => {
                  const active = k === diagramType;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setTypeOpen(false);
                        if (k !== diagramType) onSwitchType(k);
                      }}
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        border: 0,
                        borderRadius: 7,
                        background: active ? P.accentSoft : 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 9,
                        textAlign: 'left',
                        fontFamily: FONT,
                      }}
                    >
                      <span
                        style={{
                          width: 24,
                          height: 20,
                          borderRadius: 5,
                          display: 'grid',
                          placeItems: 'center',
                          background: P.logoBg,
                          color: P.logoFg,
                          font: `600 10px ${MONO}`,
                          flex: 'none',
                        }}
                      >
                        {info.badge}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: active ? P.accent : P.ink }}>
                          {info.label}
                        </div>
                        <div style={{ fontSize: 10.5, fontFamily: MONO, color: P.subtle }}>{info.header}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </nav>

      <div style={{ display: 'flex', gap: 2, padding: 2, background: P.seg, borderRadius: 8 }}>
        {[
          ['code', 'Code'],
          ['split', 'Split'],
          ['diagram', 'Diagram'],
        ].map(([k, l]) => {
          const on = normalizedView === k;
          return (
            <button
              key={k}
              onClick={() => onViewMode(k)}
              style={{
                height: 26,
                padding: '0 14px',
                border: 0,
                borderRadius: 6,
                fontSize: 12.5,
                fontWeight: on ? 600 : 500,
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

      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 8,
          minWidth: 0,
        }}
      >
        <span
          title={status[0]}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            marginRight: 4,
            fontSize: 11.5,
            color: P.subtle,
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: status[1] }} />
          {status[0]}
        </span>
        <button onClick={onToggleGuide} title="Syntax guide" style={iconBtn(guideOpen)}>
          <i className="ri-information-line" />
        </button>
        <div style={{ width: 1, height: 18, background: P.border, margin: '0 2px' }} />
        <div ref={menuRef} style={{ position: 'relative' }}>
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            title="Export options"
            style={{ ...iconBtn(menuOpen), color: P.accent }}
          >
            <i className="ri-upload-2-line" />
          </button>
          {menuOpen && (
            <div
              style={{
                position: 'absolute',
                right: 0,
                top: 34,
                width: 240,
                padding: 6,
                background: P.surface,
                borderRadius: 10,
                boxShadow: P.shadowLg,
                zIndex: 50,
              }}
            >
              <div
                style={{
                  padding: '8px 12px 6px',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '.08em',
                  textTransform: 'uppercase',
                  color: P.faint,
                }}
              >
                Export diagram
              </div>
              {EXPORTS.map(([k, icon, label]) => (
                <button
                  key={k}
                  onClick={() => {
                    setMenuOpen(false);
                    onExport(k);
                  }}
                  style={item}
                  {...hoverBg(P)}
                >
                  <i className={icon} style={{ fontSize: 15, color: P.accent }} />
                  {label}
                </button>
              ))}
              <div style={{ height: 1, background: P.divider, margin: '6px 4px' }} />
              <button
                onClick={() => {
                  onCopy();
                  setTimeout(() => setMenuOpen(false), 600);
                }}
                style={item}
                {...hoverBg(P)}
              >
                <i className={copied ? 'ri-check-line' : 'ri-file-copy-line'} style={{ fontSize: 15, color: P.accent }} />
                {copied ? 'Copied' : 'Copy Mermaid code'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ── Canvas toolbar: add items + relationship used for new connections ─── */
export const CanvasToolbar = ({
  theme,
  addItems = [],
  onAdd,
  relOptions = [],
  relValue,
  onRel,
  relCaption = 'New connections use',
  flowDir,
  onFlowDir,
}) => {
  const P = palette(theme);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [open]);

  const ct = relOptions.find((o) => o.key === relValue) || relOptions[0] || { op: '', label: '' };

  return (
    <div ref={ref} style={floating(P)} onMouseDown={(e) => e.stopPropagation()}>
      <span style={{ fontSize: 11.5, color: P.subtle, padding: '0 6px 0 8px' }}>Add</span>
      {addItems.map((v) => (
        <button
          key={v.key}
          type="button"
          onClick={() => onAdd(v.key)}
          title={`Add ${v.label.toLowerCase()}`}
          style={{
            height: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 8px 0 5px',
            border: 0,
            borderRadius: 7,
            background: 'transparent',
            cursor: 'pointer',
            fontSize: 12,
            color: P.text,
            fontFamily: FONT,
            whiteSpace: 'nowrap',
          }}
          {...hoverBg(P)}
        >
          <span
            style={{
              width: 20,
              height: 20,
              borderRadius: 5,
              display: 'grid',
              placeItems: 'center',
              font: `600 10.5px ${MONO}`,
              ...kindChip(v.hue, theme),
            }}
          >
            {v.letter}
          </span>
          {v.label}
        </button>
      ))}

      {relOptions.length > 0 && (
        <>
          <div style={{ width: 1, height: 20, background: P.border, margin: '0 4px' }} />
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setOpen(!open)}
              title="Arrow style used when connecting from node edges"
              style={{
                height: 30,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0 10px',
                border: 0,
                borderRadius: 7,
                background: open ? P.seg : 'transparent',
                cursor: 'pointer',
                fontSize: 12,
                color: P.text,
                fontFamily: FONT,
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ font: `600 12px ${MONO}`, color: P.accent }}>{ct.op || ct.key}</span>
              {ct.label}
              <span style={{ fontSize: 9, color: P.faint }}>▼</span>
            </button>
            {open && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 38,
                  width: 230,
                  padding: 4,
                  background: P.surface,
                  borderRadius: 10,
                  boxShadow: P.shadowLg,
                  zIndex: 30,
                }}
              >
                <div style={{ fontSize: 11, color: P.faint, padding: '6px 8px 4px' }}>{relCaption}</div>
                {relOptions.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => {
                      onRel(v.key);
                      setOpen(false);
                    }}
                    style={{
                      width: '100%',
                      height: 30,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '0 8px',
                      border: 0,
                      borderRadius: 6,
                      background: v.key === relValue ? P.accentSoft : 'transparent',
                      cursor: 'pointer',
                      fontSize: 12.5,
                      color: P.ink,
                      textAlign: 'left',
                      fontFamily: FONT,
                    }}
                  >
                    <span style={{ width: 46, flex: 'none', font: `600 12px ${MONO}`, color: P.accent }}>
                      {v.op || v.key}
                    </span>
                    {v.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {flowDir && onFlowDir && (
        <>
          <div style={{ width: 1, height: 20, background: P.border, margin: '0 4px' }} />
          <div style={{ display: 'flex', gap: 2, padding: 2, background: P.seg, borderRadius: 7 }}>
            {[
              ['TD', '↓ TD'],
              ['LR', '→ LR'],
            ].map(([d, lbl]) => {
              const on = flowDir === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onFlowDir(d)}
                  title={d === 'TD' ? 'Top-to-Bottom layout' : 'Left-to-Right layout'}
                  style={{
                    height: 24,
                    padding: '0 7px',
                    border: 0,
                    borderRadius: 5,
                    font: `600 10.5px ${MONO}`,
                    cursor: 'pointer',
                    background: on ? P.surface : 'transparent',
                    color: on ? P.ink : P.muted,
                    boxShadow: on ? P.segOnShadow : 'none',
                  }}
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

/* ── Zoom / history controls ───────────────────────────────────────────── */
export const ZoomControls = ({
  theme,
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
  onReset,
  onAutoLayout,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  isPreview = false,
}) => {
  const P = palette(theme);
  const icon = (disabled) => ({
    width: 30,
    height: 30,
    border: 0,
    borderRadius: 7,
    background: 'transparent',
    cursor: disabled ? 'default' : 'pointer',
    fontSize: 15,
    color: disabled ? P.faint : P.text,
    opacity: disabled ? 0.5 : 1,
    fontFamily: FONT,
  });
  const text = {
    height: 30,
    padding: '0 10px',
    border: 0,
    borderRadius: 7,
    background: 'transparent',
    cursor: 'pointer',
    fontSize: 12,
    color: P.text,
    fontFamily: FONT,
    whiteSpace: 'nowrap',
  };
  const sep = <div style={{ width: 1, height: 20, background: P.border, margin: '0 4px' }} />;

  return (
    <div style={{ ...floating(P), gap: 2 }} onMouseDown={(e) => e.stopPropagation()}>
      {!isPreview && (
        <>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (⌘Z)"
            style={icon(!canUndo)}
            {...(canUndo ? hoverBg(P) : {})}
          >
            ↶
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (⇧⌘Z)"
            style={icon(!canRedo)}
            {...(canRedo ? hoverBg(P) : {})}
          >
            ↷
          </button>
          {sep}
        </>
      )}
      <button type="button" onClick={onZoomOut} title="Zoom out" style={icon(false)} {...hoverBg(P)}>
        −
      </button>
      <div style={{ width: 46, textAlign: 'center', font: `500 11.5px ${MONO}`, color: P.muted }}>
        {Math.round(zoom * 100)}%
      </div>
      <button type="button" onClick={onZoomIn} title="Zoom in" style={icon(false)} {...hoverBg(P)}>
        +
      </button>
      {sep}
      <button type="button" onClick={onFit} style={text} {...hoverBg(P)}>
        Fit
      </button>
      {!isPreview && onAutoLayout && (
        <button type="button" onClick={onAutoLayout} title="Reset moved elements to auto layout" style={text} {...hoverBg(P)}>
          Auto layout
        </button>
      )}
      {!isPreview && onReset && !onAutoLayout && (
        <button type="button" onClick={onReset} style={text} {...hoverBg(P)}>
          100%
        </button>
      )}
    </div>
  );
};

/* ── Syntax guide panel (info button) ───────────────────────────────────── */
const GUIDES = {
  sequence: [
    ['Participants & Actors', 'actor User as Customer\nparticipant Web as Web App\ndatabase DB as Primary DB'],
    ['Custom Styling', 'actor User [bg: #eff6ff, border: #3b82f6, color: #1e40af]\nWeb -> API: Login [color: #2f6bd6, moving: true]'],
    ['Messages & Replies', 'User -> Web: Sync request\nWeb --> User: Async response\nAPI ->> DB: Direct call\nDB -->> API: Dashed reply'],
    ['Activations & Notes', 'activate API [bg: #f0fdf4, border: #22c55e]\nnote over API: Validate token\ndeactivate API'],
    ['Conditional Blocks', 'alt Success\n  API --> Web: 200 OK\nelse Invalid\n  API --> Web: 401 Unauthorized\nend'],
  ],
  flow: [
    ['Direction Header', 'flowchart TD   %% Top to Down\nflowchart LR   %% Left to Right'],
    ['Node Shapes', 'Start(["Start / End"])\nStep1["Process Step"]\nCheck{"Is Valid?"}\nDB[("Database")]\nSub[["Subprocess"]]'],
    ['Custom Node Colors', 'Step1["Checkout"] [bg: #eff6ff, border: #3b82f6, color: #1e40af]'],
    ['Connections & Branches', 'Start --> Step1\nStep1 --> Check\nCheck -->|Yes| DB\nCheck -.->|No| Retry\nDB ==> Finish'],
    ['Canvas Edge Actions', '• Hover any node & drag a border handle to another node to connect.\n• Drag a handle to empty space (or click it) to add a connected step.\n• Hover an edge and click + to insert or branch a flow.'],
  ],
};

export const GuidePanel = ({ theme, diagramType = 'sequence', onClose, onCopyContext }) => {
  const P = palette(theme);
  return (
    <div
      style={{
        width: 300,
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        borderLeft: `1px solid ${P.border}`,
        background: P.surface,
        fontFamily: FONT,
        minHeight: 0,
      }}
    >
      <div
        style={{
          height: 40,
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '0 12px 0 16px',
          borderBottom: `1px solid ${P.divider}`,
        }}
      >
        <i className="ri-information-line" style={{ color: P.accent, fontSize: 15 }} />
        <span
          style={{
            flex: 1,
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: P.text,
          }}
        >
          Syntax guide
        </span>
        <button
          type="button"
          onClick={onClose}
          title="Close guide"
          style={{
            width: 26,
            height: 26,
            border: 0,
            borderRadius: 6,
            background: 'transparent',
            color: P.subtle,
            cursor: 'pointer',
            fontSize: 16,
          }}
          {...hoverBg(P)}
        >
          <i className="ri-close-line" />
        </button>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '8px 16px 16px' }}>
        {(GUIDES[diagramType] || GUIDES.sequence).map(([title, snippet]) => (
          <div key={title} style={{ marginTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: P.ink, marginBottom: 6 }}>{title}</div>
            <pre
              style={{
                margin: 0,
                padding: '8px 10px',
                borderRadius: 8,
                background: P.field,
                border: `1px solid ${P.divider}`,
                font: `500 11.5px/1.55 ${MONO}`,
                color: P.text,
                whiteSpace: 'pre-wrap',
              }}
            >
              {snippet}
            </pre>
          </div>
        ))}
      </div>
      <div style={{ flex: 'none', padding: 12, borderTop: `1px solid ${P.divider}` }}>
        <button
          type="button"
          onClick={onCopyContext}
          style={{
            width: '100%',
            height: 32,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            border: `1px solid ${P.border}`,
            borderRadius: 8,
            background: P.surface,
            color: P.ink,
            fontSize: 12.5,
            fontWeight: 500,
            cursor: 'pointer',
            fontFamily: FONT,
          }}
          {...hoverBg(P)}
        >
          <i className="ri-sparkling-line" style={{ color: P.accent }} />
          Copy AI context
        </button>
      </div>
    </div>
  );
};

/* ── Status bar ─────────────────────────────────────────────────────────── */
export const StatusBar = ({ theme, countLabel, footer = 'mermaid · sequenceDiagram', error }) => {
  const P = palette(theme);
  return (
    <div
      style={{
        height: 28,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '0 16px',
        borderTop: `1px solid ${P.border}`,
        background: P.surface,
        fontSize: 11.5,
        color: P.subtle,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        fontFamily: FONT,
      }}
    >
      <span>{countLabel}</span>
      {error && (
        <span style={{ color: P.danger, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {error.line != null ? `Ln ${error.line + 1}: ` : ''}
          {error.msg || String(error)}
        </span>
      )}
      <div style={{ flex: 1 }} />
      <span style={{ fontFamily: MONO }}>{footer}</span>
    </div>
  );
};

/* ── Quick popover when dragging/clicking from a Node Edge or Flow Edge ── */
export const EdgeQuickAddMenu = ({
  theme,
  menu,
  shapes = [],
  existingNodes = [],
  onCreateConnectedNode,
  onConnectExistingNode,
  onInsertOnEdge,
  onBranchFromEdge,
  onClose,
}) => {
  const P = palette(theme);
  const [branchLabel, setBranchLabel] = useState('');
  const menuRef = useRef(null);

  useEffect(() => {
    setBranchLabel('');
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const h = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) onClose();
    };
    const k = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', h);
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('mousedown', h);
      window.removeEventListener('keydown', k);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const left = Math.max(12, Math.min(menu.x, (menu.boundsW || 900) - 248));
  const top = Math.max(12, Math.min(menu.y, (menu.boundsH || 640) - 330));
  const isEdgeAction = menu.mode === 'edge';

  const otherNodes = existingNodes.filter((n) => n.id !== menu.sourceId);

  return (
    <div
      ref={menuRef}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        left,
        top,
        width: 240,
        padding: 8,
        background: P.surface,
        borderRadius: 11,
        boxShadow: P.shadowLg,
        zIndex: 45,
        fontFamily: FONT,
        color: P.ink,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 4px' }}>
        <span
          style={{
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: P.faint,
          }}
        >
          {isEdgeAction
            ? `Edge ${menu.edge?.from} → ${menu.edge?.to}`
            : `Add flow from ${menu.sourceId}`}
        </span>
        <button
          type="button"
          onClick={onClose}
          style={{
            width: 20,
            height: 20,
            border: 0,
            borderRadius: 5,
            background: 'transparent',
            color: P.subtle,
            cursor: 'pointer',
            fontSize: 14,
            lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>

      <input
        value={branchLabel}
        onChange={(e) => setBranchLabel(e.target.value)}
        placeholder="Optional branch label (e.g. Yes / No)"
        style={{
          height: 28,
          padding: '0 8px',
          border: `1px solid ${P.border}`,
          borderRadius: 7,
          background: P.field,
          color: P.ink,
          font: `500 11.5px ${FONT}`,
          outline: 'none',
        }}
      />

      {isEdgeAction ? (
        <>
          <div style={{ fontSize: 11, color: P.subtle, padding: '2px 4px 0' }}>Insert step on this edge</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {shapes.map((s) => (
              <button
                key={`ins-${s.key}`}
                type="button"
                onClick={() => {
                  onInsertOnEdge(menu.edgeIndex, s.key);
                  onClose();
                }}
                style={{
                  height: 29,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0 7px',
                  border: 0,
                  borderRadius: 6,
                  background: 'transparent',
                  cursor: 'pointer',
                  fontSize: 12,
                  color: P.ink,
                  fontFamily: FONT,
                  textAlign: 'left',
                }}
                {...hoverBg(P)}
              >
                <span
                  style={{
                    width: 19,
                    height: 19,
                    borderRadius: 5,
                    display: 'grid',
                    placeItems: 'center',
                    font: `600 10px ${MONO}`,
                    ...kindChip(s.hue, theme),
                  }}
                >
                  {s.letter}
                </span>
                <span>Insert {s.label}</span>
              </button>
            ))}
          </div>
          <div style={{ height: 1, background: P.divider, margin: '2px 0' }} />
          <button
            type="button"
            onClick={() => {
              onBranchFromEdge(menu.edge.from, 'rect', branchLabel.trim());
              onClose();
            }}
            style={{
              height: 28,
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '0 7px',
              border: 0,
              borderRadius: 6,
              background: 'transparent',
              cursor: 'pointer',
              fontSize: 12,
              color: P.accent,
              fontWeight: 500,
              fontFamily: FONT,
            }}
            {...hoverBg(P)}
          >
            <span>↳</span> Branch new step from {menu.edge.from}
          </button>
          {otherNodes.length > 0 && (
            <>
              <div style={{ fontSize: 10.5, color: P.faint, padding: '2px 4px 0' }}>
                Connect {menu.edge.from} to another flow
              </div>
              <div style={{ maxHeight: 90, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                {otherNodes
                  .filter((n) => n.id !== menu.edge?.to)
                  .map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        onConnectExistingNode({
                          from: menu.edge.from,
                          to: n.id,
                          label: branchLabel.trim(),
                        });
                        onClose();
                      }}
                      style={{
                        height: 26,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        padding: '0 7px',
                        border: 0,
                        borderRadius: 6,
                        background: 'transparent',
                        cursor: 'pointer',
                        fontSize: 11.5,
                        color: P.text,
                        fontFamily: FONT,
                        textAlign: 'left',
                      }}
                      {...hoverBg(P)}
                    >
                      <span style={{ color: P.accent, fontFamily: MONO }}>→</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {n.label || n.id}
                      </span>
                    </button>
                  ))}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {shapes.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => {
                  onCreateConnectedNode({
                    sourceId: menu.sourceId,
                    targetId: null,
                    shapeKey: s.key,
                    branchLabel: branchLabel.trim(),
                  });
                  onClose();
                }}
                style={{
                  height: 29,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0 7px',
                  border: 0,
                  borderRadius: 6,
                  background: 'transparent',
                  cursor: 'pointer',
                  fontSize: 12,
                  color: P.ink,
                  fontFamily: FONT,
                  textAlign: 'left',
                }}
                {...hoverBg(P)}
              >
                <span
                  style={{
                    width: 19,
                    height: 19,
                    borderRadius: 5,
                    display: 'grid',
                    placeItems: 'center',
                    font: `600 10px ${MONO}`,
                    ...kindChip(s.hue, theme),
                  }}
                >
                  {s.letter}
                </span>
                <span>Add {s.label}</span>
              </button>
            ))}
          </div>

          {otherNodes.length > 0 && (
            <>
              <div style={{ height: 1, background: P.divider, margin: '2px 0' }} />
              <div style={{ fontSize: 10.5, color: P.faint, padding: '0 4px' }}>Connect to existing flow</div>
              <div style={{ maxHeight: 110, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                {otherNodes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onConnectExistingNode({
                        from: menu.sourceId,
                        to: n.id,
                        label: branchLabel.trim(),
                      });
                      onClose();
                    }}
                    style={{
                      height: 27,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '0 7px',
                      border: 0,
                      borderRadius: 6,
                      background: 'transparent',
                      cursor: 'pointer',
                      fontSize: 11.5,
                      color: P.text,
                      fontFamily: FONT,
                      textAlign: 'left',
                    }}
                    {...hoverBg(P)}
                  >
                    <span style={{ color: P.accent, fontFamily: MONO }}>→</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {n.label || n.id}{' '}
                      <span style={{ color: P.faint, fontFamily: MONO, fontSize: 10.5 }}>({n.id})</span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
