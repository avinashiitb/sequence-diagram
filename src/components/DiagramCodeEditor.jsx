import React, { useRef, useMemo, useEffect, useCallback } from 'react';
import { FONT, MONO } from '../theme/flowTheme';

const LIGHT = {
  bg: '#ffffff',
  gutter: '#ffffff',
  gutterLine: '#f1efea',
  border: '#e6e3dc',
  headBorder: '#eeebe5',
  text: '#3a3834',
  ink: '#1d1c1a',
  num: '#c2beb5',
  muted: '#6b6862',
  pill: '#f1efea',
  hlBg: 'oklch(0.965 0.02 255)',
  errBg: 'oklch(0.97 0.02 25)',
  errPanel: '#fffbfa',
  caret: '#1d1c1a',
};

const DARK = {
  bg: '#161618',
  gutter: '#161618',
  gutterLine: '#222226',
  border: '#2b2b2f',
  headBorder: '#2b2b2f',
  text: '#d6d4cf',
  ink: '#f2f1ee',
  num: '#55534e',
  muted: '#9a978f',
  pill: '#242428',
  hlBg: 'oklch(0.3 0.05 255)',
  errBg: 'oklch(0.3 0.06 25)',
  errPanel: '#1d1618',
  caret: '#f2f1ee',
};

const ACCENT = { light: '#2f6bd6', dark: '#6b9bff' };
const ERR = 'oklch(0.6 0.17 25)';

const tokColor = (k, P, dark) =>
  ({
    comment: { c: dark ? '#6f6c66' : '#a29e96', s: 'italic' },
    string: { c: 'oklch(0.62 0.14 45)' },
    annotation: { c: 'oklch(0.6 0.12 160)' },
    operator: { c: dark ? ACCENT.dark : ACCENT.light, w: 600 },
    keyword: { c: dark ? 'oklch(0.72 0.15 300)' : 'oklch(0.5 0.17 300)', w: 600 },
    className: { c: P.ink, w: 600 },
    brace: { c: dark ? '#6f6c66' : '#a29e96' },
    type: { c: P.muted },
  }[k] || { c: P.text });

const LH = 20;

const btn = (P) => ({
  height: 26,
  padding: '0 10px',
  border: 0,
  borderRadius: 6,
  background: 'transparent',
  color: P.muted,
  fontSize: 12,
  fontFamily: FONT,
  cursor: 'pointer',
});

/**
 * UML-Diagram-style code editor with syntax colouring, line numbers,
 * error bar, and highlighted range for the current canvas selection.
 */
const DiagramCodeEditor = ({
  code,
  onChange,
  errors = [],
  highlight,
  onCaretLine,
  onCopy,
  copied,
  theme = 'light',
  fileLabel = 'diagram.mmd',
  badgeLabel = 'Mermaid',
  tokenize,
  style,
}) => {
  const dark = theme === 'dark';
  const P = dark ? DARK : LIGHT;
  const scroller = useRef(null);
  const lines = useMemo(() => String(code || '').split('\n'), [code]);
  const errLines = useMemo(() => new Set(errors.filter((e) => e.line != null).map((e) => e.line)), [errors]);

  useEffect(() => {
    if (!highlight || !scroller.current) return;
    const el = scroller.current;
    const y = 12 + highlight[0] * LH;
    if (y < el.scrollTop + 20 || y > el.scrollTop + el.clientHeight - 60) {
      el.scrollTo({ top: Math.max(0, y - 80), behavior: 'smooth' });
    }
  }, [highlight]);

  const caret = useCallback(
    (e) => {
      const ta = e.target;
      onCaretLine?.(ta.value.slice(0, ta.selectionStart).split('\n').length - 1);
    },
    [onCaretLine]
  );

  const onKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const ta = e.target;
    const s = ta.selectionStart;
    const en = ta.selectionEnd;
    onChange(ta.value.slice(0, s) + '  ' + ta.value.slice(en));
    setTimeout(() => {
      ta.selectionStart = ta.selectionEnd = s + 2;
    }, 0);
  };

  const inRange = (i) => highlight && i >= highlight[0] && i <= highlight[1];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        background: P.bg,
        borderRight: `1px solid ${P.border}`,
        ...style,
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
          borderBottom: `1px solid ${P.headBorder}`,
        }}
      >
        <span style={{ font: `500 12px ${MONO}`, color: P.ink }}>{fileLabel}</span>
        <span style={{ fontSize: 11, color: P.muted, padding: '2px 7px', borderRadius: 5, background: P.pill }}>
          {badgeLabel}
        </span>
        <div style={{ flex: 1 }} />
        {onCopy && (
          <button type="button" onClick={onCopy} style={btn(P)}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>

      <div ref={scroller} style={{ flex: 1, overflow: 'auto', fontFamily: MONO, fontSize: 13, lineHeight: `${LH}px` }}>
        <div style={{ display: 'flex', width: 'max-content', minWidth: '100%', minHeight: '100%' }}>
          <div
            style={{
              position: 'sticky',
              left: 0,
              zIndex: 1,
              flex: 'none',
              width: 48,
              padding: '12px 0 40px',
              background: P.gutter,
              borderRight: `1px solid ${P.gutterLine}`,
              textAlign: 'right',
              userSelect: 'none',
            }}
          >
            {lines.map((_, i) => (
              <div
                key={i}
                style={{
                  height: LH,
                  paddingRight: 12,
                  fontSize: 11.5,
                  color: errLines.has(i) ? ERR : inRange(i) ? ACCENT[theme] : P.num,
                }}
              >
                {i + 1}
              </div>
            ))}
          </div>
          <div style={{ position: 'relative', flex: 1 }}>
            <div style={{ padding: '12px 0 40px' }} aria-hidden="true">
              {lines.map((l, i) => (
                <div
                  key={i}
                  style={{
                    height: LH,
                    padding: '0 20px 0 16px',
                    whiteSpace: 'pre',
                    background: errLines.has(i) ? P.errBg : inRange(i) ? P.hlBg : 'transparent',
                  }}
                >
                  {(tokenize ? tokenize(l) : [{ k: 'plain', t: l }]).map((t, j) => {
                    const c = tokColor(t.k, P, dark);
                    return (
                      <span
                        key={j}
                        style={{ color: c.c, fontWeight: c.w || 400, fontStyle: c.s || 'normal' }}
                      >
                        {t.t}
                      </span>
                    );
                  })}
                  {l === '' ? ' ' : null}
                </div>
              ))}
            </div>
            <textarea
              value={code}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              onClick={caret}
              onKeyUp={caret}
              wrap="off"
              spellCheck={false}
              aria-label="Mermaid diagram code"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                margin: 0,
                padding: '12px 20px 40px 16px',
                border: 0,
                outline: 'none',
                resize: 'none',
                overflow: 'hidden',
                background: 'transparent',
                color: 'transparent',
                caretColor: P.caret,
                whiteSpace: 'pre',
                fontFamily: MONO,
                fontSize: 13,
                lineHeight: `${LH}px`,
                tabSize: 2,
              }}
            />
          </div>
        </div>
      </div>

      {errors.length > 0 && (
        <div
          style={{
            flex: 'none',
            maxHeight: 110,
            overflow: 'auto',
            borderTop: `1px solid ${P.headBorder}`,
            padding: '8px 0',
            background: P.errPanel,
          }}
        >
          {errors.map((er, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, padding: '3px 16px', fontSize: 12, color: P.muted }}>
              {er.line != null && (
                <span style={{ fontFamily: MONO, color: ERR, flex: 'none' }}>Ln {er.line + 1}</span>
              )}
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {er.msg}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default DiagramCodeEditor;
