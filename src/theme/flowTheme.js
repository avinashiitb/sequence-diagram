// Shared palette for the Flow and Sequence diagram UI (light + dark), matching UML diagram plugin design.
export const FONT = '"Geist", "Inter", system-ui, sans-serif';
export const MONO = '"Geist Mono", "JetBrains Mono", "Fira Code", monospace';

const LIGHT = {
  appBg: "#FBFAF8",
  surface: "#FFFFFF",
  canvas: "#F6F5F1",
  border: "#E6E3DC",
  divider: "#EEEBE5",
  seg: "#F1EFEA",
  ink: "#1D1C1A",
  text: "#3A3834",
  muted: "#6B6862",
  subtle: "#8A867E",
  faint: "#A29E96",
  hover: "#F6F5F1",
  field: "#FBFAF8",
  accent: "#2F6BD6",
  accentSoft: "#EEF3FC",
  danger: "oklch(0.55 0.17 25)",
  dangerSoft: "#FBEDEB",
  dangerBorder: "#F1DAD6",
  dot: "#D3CFC6",
  logoBg: "#1D1C1A",
  logoFg: "#FFFFFF",
  shadowSm: "0 0 0 1px #E6E3DC, 0 4px 12px -6px rgba(29,28,26,.12)",
  shadowLg: "0 0 0 1px #E6E3DC, 0 16px 40px -16px rgba(29,28,26,.22)",
  segOnShadow: "0 1px 2px rgba(29,28,26,.08)",
  ok: "oklch(0.65 0.15 155)",
  warn: "oklch(0.75 0.14 75)",
};

const DARK = {
  appBg: "#121214",
  surface: "#1A1A1D",
  canvas: "#141416",
  border: "#2B2B2F",
  divider: "#26262A",
  seg: "#232327",
  ink: "#F2F1EE",
  text: "#D6D4CF",
  muted: "#A8A59E",
  subtle: "#8C8983",
  faint: "#6F6C66",
  hover: "#232327",
  field: "#161618",
  accent: "#6B9BFF",
  accentSoft: "rgba(107,155,255,.14)",
  danger: "oklch(0.7 0.15 25)",
  dangerSoft: "rgba(220,80,60,.12)",
  dangerBorder: "#4A2A26",
  dot: "#2E2E33",
  logoBg: "#F2F1EE",
  logoFg: "#121214",
  shadowSm: "0 0 0 1px #2B2B2F, 0 6px 16px -8px rgba(0,0,0,.6)",
  shadowLg: "0 0 0 1px #2B2B2F, 0 20px 44px -16px rgba(0,0,0,.7)",
  segOnShadow: "0 1px 2px rgba(0,0,0,.4)",
  ok: "oklch(0.7 0.15 155)",
  warn: "oklch(0.78 0.14 75)",
};

export const palette = (theme) => (theme === "dark" ? DARK : LIGHT);

export const kindChip = (hue, theme) =>
  theme === "dark"
    ? { background: `oklch(0.32 0.06 ${hue})`, color: `oklch(0.82 0.11 ${hue})` }
    : { background: `oklch(0.95 0.035 ${hue})`, color: `oklch(0.5 0.13 ${hue})` };
