import React from 'react';
import { palette, kindChip, FONT, MONO } from '../theme/flowTheme';
import { DIAGRAM_TYPES } from './DiagramToolbar';

export function StartTypePanel({ theme = 'light', value, onPick, onSelectType, onExample, onUseExample }) {
  const P = palette(theme);
  const pick = onPick || onSelectType;
  const example = onExample || onUseExample;

  return (
    <div
      style={{
        width: 'min(640px, calc(100% - 48px))',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        fontFamily: FONT,
        pointerEvents: 'auto',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: P.ink }}>Choose a diagram type</div>
        <div style={{ fontSize: 13, color: P.subtle, textWrap: 'pretty' }}>
          This file will open as the type you pick, or start with a working example.
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
        {Object.entries(DIAGRAM_TYPES).map(([k, v]) => {
          const on = k === value;
          return (
            <div
              key={k}
              onClick={() => pick && pick(k)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  pick && pick(k);
                }
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                padding: 16,
                borderRadius: 12,
                cursor: 'pointer',
                background: P.surface,
                boxShadow: on
                  ? `0 0 0 2px ${P.accent}, 0 10px 28px -14px rgba(47,107,214,.45)`
                  : P.shadowSm,
                transition: 'box-shadow .15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                    background: P.logoBg,
                    color: P.logoFg,
                    font: `600 11px ${MONO}`,
                  }}
                >
                  {v.badge}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: P.ink }}>{v.label}</div>
                  <div style={{ font: `11px ${MONO}`, color: P.faint }}>{v.header}</div>
                </div>
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    flex: 'none',
                    boxShadow: `inset 0 0 0 ${on ? 5 : 1.5}px ${on ? P.accent : P.border}`,
                    background: P.surface,
                  }}
                />
              </div>

              <div style={{ fontSize: 12.5, color: P.muted, lineHeight: 1.45, textWrap: 'pretty' }}>
                {v.desc}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {v.kinds.map(([l, hue]) => (
                  <span
                    key={l}
                    style={{
                      minWidth: 20,
                      height: 20,
                      padding: '0 5px',
                      borderRadius: 5,
                      display: 'grid',
                      placeItems: 'center',
                      font: `600 10px ${MONO}`,
                      ...kindChip(hue, theme),
                    }}
                  >
                    {l}
                  </span>
                ))}
                <span style={{ flex: 1 }} />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    example && example(k);
                  }}
                  style={{
                    height: 26,
                    padding: '0 10px',
                    border: `1px solid ${P.border}`,
                    borderRadius: 7,
                    background: P.surface,
                    color: P.text,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    fontFamily: FONT,
                  }}
                >
                  Use example
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
