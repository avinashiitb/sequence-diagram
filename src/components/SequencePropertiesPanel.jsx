import React, { useState } from 'react';
import {
  COLOR_PRESETS,
  ARROW_OPTIONS,
  PARTICIPANT_KINDS,
  NOTE_PLACEMENTS,
} from '../utils/sequenceSync';
import { palette, kindChip, FONT, MONO } from '../theme/flowTheme';
import { shell, field, Label, focus, Header, DeleteBtn } from './FlowPropertiesPanel';

function toHexColor(colorStr, fallback = '#3b82f6') {
  if (!colorStr) return fallback;
  const c = colorStr.trim();
  if (/^#([0-9a-f]{6})$/i.test(c)) return c;
  if (/^#([0-9a-f]{3})$/i.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  }
  return fallback;
}

export function SequencePropertiesPanel({
  theme = 'light',
  selectedItem,
  participants = [],
  onUpdateParticipant,
  onDeleteParticipant,
  onAddMessage,
  onUpdateMessage,
  onDeleteMessage,
  onUpdateNote,
  onDeleteNote,
  onClose,
}) {
  const P = palette(theme);
  const [callTarget, setCallTarget] = useState('');
  const [callText, setCallText] = useState('');

  if (!selectedItem) return null;
  const { type, data } = selectedItem;

  /* ── PARTICIPANT PANEL ── */
  if (type === 'participant') {
    const currentKind = data.kind || 'participant';
    const kInfo = PARTICIPANT_KINDS.find((k) => k.key === currentKind) || PARTICIPANT_KINDS[0];
    const styles = data.styles || {};
    const currentBg = styles.bg || styles.fill || '#ffffff';
    const currentBorder = styles.border || styles.stroke || '#cbd5e1';
    const currentColor = styles.color || styles.textcolor || '#0f172a';

    const chip = (
      <div
        style={{
          width: 24,
          height: 24,
          borderRadius: 6,
          display: 'grid',
          placeItems: 'center',
          font: `600 11px ${MONO}`,
          ...kindChip(kInfo.hue || 255, theme),
        }}
      >
        {kInfo.letter || 'P'}
      </div>
    );

    const handleQuickCall = () => {
      if (!callTarget) return;
      onAddMessage?.({
        from: data.alias,
        to: callTarget,
        arrow: '->',
        text: callText.trim() || 'Request',
      });
      setCallTarget('');
      setCallText('');
    };

    return (
      <div style={shell(P)} onMouseDown={(e) => e.stopPropagation()}>
        <Header P={P} chip={chip} title={kInfo.label} onClose={onClose} />
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Kind</Label>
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
              {PARTICIPANT_KINDS.map((k) => {
                const on = currentKind === k.key;
                return (
                  <button
                    key={k.key}
                    type="button"
                    onClick={() => onUpdateParticipant(data.alias, { kind: k.key })}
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
                    {k.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.2fr)', gap: 8 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <Label P={P}>Identifier</Label>
              <input
                value={data.alias || ''}
                onChange={(e) => onUpdateParticipant(data.alias, { alias: e.target.value })}
                placeholder="e.g. API"
                style={field(P)}
                {...focus(P)}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <Label P={P}>Display label</Label>
              <input
                value={data.label || ''}
                onChange={(e) => onUpdateParticipant(data.alias, { label: e.target.value })}
                placeholder="e.g. Gateway Service"
                style={field(P, { font: `500 12.5px ${FONT}` })}
                {...focus(P)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Color theme</Label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6 }}>
              {COLOR_PRESETS.map((preset) => {
                const isSelected = currentBg.toLowerCase() === preset.bg.toLowerCase();
                return (
                  <button
                    key={preset.name}
                    type="button"
                    title={preset.name}
                    onClick={() =>
                      onUpdateParticipant(data.alias, {
                        styles: { bg: preset.bg, border: preset.border, color: preset.color },
                      })
                    }
                    style={{
                      height: 24,
                      borderRadius: 6,
                      background: preset.bg,
                      border: `2px solid ${isSelected ? P.accent : preset.border}`,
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
                ['Fill', currentBg, (v) => onUpdateParticipant(data.alias, { styles: { bg: v } })],
                ['Border', currentBorder, (v) => onUpdateParticipant(data.alias, { styles: { border: v } })],
                ['Text', currentColor, (v) => onUpdateParticipant(data.alias, { styles: { color: v } })],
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

          {participants.length > 0 && onAddMessage && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Label P={P}>Send message to participant</Label>
              <select
                value={callTarget}
                onChange={(e) => setCallTarget(e.target.value)}
                style={{ ...field(P, { font: `500 12px ${FONT}` }), cursor: 'pointer' }}
              >
                <option value="">Select target participant…</option>
                {participants.map((p) => (
                  <option key={p.alias} value={p.alias}>
                    {p.alias} {p.label && p.label !== p.alias ? `(${p.label})` : ''}
                  </option>
                ))}
              </select>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  value={callText}
                  onChange={(e) => setCallText(e.target.value)}
                  placeholder="Call text (e.g. Fetch user)"
                  style={field(P, { flex: 1, font: `500 12px ${FONT}` })}
                  {...focus(P)}
                />
                <button
                  type="button"
                  onClick={handleQuickCall}
                  disabled={!callTarget}
                  style={{
                    height: 30,
                    padding: '0 12px',
                    border: 0,
                    borderRadius: 7,
                    background: callTarget ? P.accent : P.seg,
                    color: callTarget ? '#ffffff' : P.faint,
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: callTarget ? 'pointer' : 'not-allowed',
                    fontFamily: FONT,
                    flex: 'none',
                  }}
                >
                  Add
                </button>
              </div>
            </div>
          )}

          <DeleteBtn P={P} onClick={() => onDeleteParticipant(data.alias)}>
            Delete participant
          </DeleteBtn>
        </div>
      </div>
    );
  }

  /* ── MESSAGE PANEL ── */
  if (type === 'message') {
    const styles = data.styles || {};
    const currentLineColor = styles.color || styles.stroke || '#2f6bd6';
    const currentLabelColor = styles.labelcolor || styles.color || '#3a3834';
    const isMoving = styles.moving === true || styles.moving === 'true';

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

    return (
      <div style={shell(P)} onMouseDown={(e) => e.stopPropagation()}>
        <Header P={P} chip={chip} title="Message / Call" onClose={onClose} />
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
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
              {data.from} <span style={{ color: P.accent }}>{data.arrow || '->'}</span> {data.to}
            </div>
            <button
              type="button"
              onClick={() => onUpdateMessage(data.index, { from: data.to, to: data.from })}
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
              }}
            >
              ⇄ Swap
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Message label</Label>
            <input
              value={data.text || ''}
              onChange={(e) => onUpdateMessage(data.index, { text: e.target.value })}
              placeholder="e.g. POST /auth/login"
              style={field(P, { font: `500 12.5px ${FONT}` })}
              {...focus(P)}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Arrow style</Label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4 }}>
              {ARROW_OPTIONS.map((opt) => {
                const on = data.arrow === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onUpdateMessage(data.index, { arrow: opt.key })}
                    style={{
                      height: 34,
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
                    <span style={{ width: 30, flex: 'none', font: `600 11.5px ${MONO}`, color: P.accent }}>
                      {opt.key}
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
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 10px',
              background: P.field,
              border: `1px solid ${P.border}`,
              borderRadius: 8,
              cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: P.ink }}>Flow animation</span>
              <span style={{ fontSize: 11, color: P.subtle }}>Animated pulse along arrow</span>
            </div>
            <input
              type="checkbox"
              checked={isMoving}
              onChange={(e) => onUpdateMessage(data.index, { styles: { moving: e.target.checked } })}
              style={{ width: 16, height: 16, accentColor: P.accent, cursor: 'pointer' }}
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {[
              ['Line color', currentLineColor, (v) => onUpdateMessage(data.index, { styles: { color: v } })],
              ['Label color', currentLabelColor, (v) => onUpdateMessage(data.index, { styles: { labelcolor: v } })],
            ].map(([lbl, val, setter]) => (
              <div
                key={lbl}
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
                  value={toHexColor(val)}
                  onChange={(e) => setter(e.target.value)}
                  style={{ width: 20, height: 20, border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
                />
                <span style={{ fontSize: 11, color: P.subtle }}>{lbl}</span>
              </div>
            ))}
          </div>

          <DeleteBtn P={P} onClick={() => onDeleteMessage(data.index)}>
            Delete message
          </DeleteBtn>
        </div>
      </div>
    );
  }

  /* ── NOTE PANEL ── */
  if (type === 'note') {
    const styles = data.styles || {};
    const currentBg = styles.bg || styles.fill || '#fef9c3';
    const currentBorder = styles.border || styles.stroke || '#eab308';
    const currentColor = styles.color || styles.textcolor || '#713f12';

    const chip = (
      <div
        style={{
          width: 24,
          height: 24,
          borderRadius: 6,
          display: 'grid',
          placeItems: 'center',
          font: `600 11px ${MONO}`,
          ...kindChip(75, theme),
        }}
      >
        N
      </div>
    );

    return (
      <div style={shell(P)} onMouseDown={(e) => e.stopPropagation()}>
        <Header P={P} chip={chip} title="Note" onClose={onClose} />
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Placement</Label>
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
              {NOTE_PLACEMENTS.map((p) => {
                const on = data.placement === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => onUpdateNote(data.index, { placement: p.key })}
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
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Target participant</Label>
            <select
              value={data.target || ''}
              onChange={(e) => onUpdateNote(data.index, { target: e.target.value })}
              style={{ ...field(P, { font: `500 12px ${FONT}` }), cursor: 'pointer' }}
            >
              {participants.map((p) => (
                <option key={p.alias} value={p.alias}>
                  {p.alias} {p.label && p.label !== p.alias ? `(${p.label})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label P={P}>Note text</Label>
            <textarea
              rows={3}
              value={(data.text || '').replace(/\\n/g, '\n')}
              onChange={(e) =>
                onUpdateNote(data.index, { text: e.target.value.replace(/\n/g, '\\n') })
              }
              placeholder="Enter note text…"
              style={{
                ...field(P, { height: 'auto', padding: '7px 8px', font: `500 12px/1.45 ${FONT}` }),
                resize: 'vertical',
              }}
              {...focus(P)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
            {[
              ['Fill', currentBg, (v) => onUpdateNote(data.index, { styles: { bg: v } })],
              ['Border', currentBorder, (v) => onUpdateNote(data.index, { styles: { border: v } })],
              ['Text', currentColor, (v) => onUpdateNote(data.index, { styles: { color: v } })],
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
                  style={{ width: 20, height: 20, border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
                />
                <span style={{ fontSize: 11, color: P.subtle }}>{lbl}</span>
              </div>
            ))}
          </div>

          <DeleteBtn P={P} onClick={() => onDeleteNote(data.index)}>
            Delete note
          </DeleteBtn>
        </div>
      </div>
    );
  }

  return null;
}
