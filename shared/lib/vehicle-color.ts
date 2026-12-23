const NAMED_COLORS: Array<[RegExp, string]> = [
  // MG/SAIC factory paints. Hex values are sampled from AutomotiveTouchup OEM
  // paint-chip photos (MG catalog 2021-2024): average RGB of the lit midtone
  // pixels (brightness percentiles 50-85) of each chip image.
  // White — WSB (YW/FW, Dover/Arctic/York White), WSD (pearl).
  [/\bwsb\b|\byw\b|\bfw\b|dover\s*white|arctic\s*white|york\s*white|elegant\s*white|snow\s*white|arktik\s*beyaz/i, '#dfe2de'],
  [/\bwsd\b|\bndp\b|pearl\s*white|inci\s*beyaz|zhu\s*guang\s*bai/i, '#edefe4'],
  // Black — PBC (5PBC/AAA, Pebble Black, Black Pearl, Black Knight).
  [/\bpbc\b|\b5pbc\b|\baaa\b|pebble\s*black|black\s*pearl|black\s*knight|pearl\s*black|inci\s*siyah/i, '#303133'],
  // Grey — PAG (5PAG/5ZBY/ZBY, Andes/Camden/Cool Grey); sampled from the
  // matching grey-family LME chip (Cyber Grey / Iron Oxide).
  [/\bpag\b|\b5pag\b|\bzby\b|\b5zby\b|\blme\b|andes\s*grey|andes\s*gray|camden\s*grey|camden\s*gray|cool\s*grey|cool\s*gray|cyber\s*grey|iron\s*oxide|demir\s*oksit/i, '#585352'],
  [/\bwlg\b|beton\s*grey|wanaka\s*grey|wa\s*na\s*ka/i, '#818688'],
  // Silver — SSA (5ZBX, Medal/Sterling/Sloane Silver); MBC and LMD variants.
  [/\bssa\b|\b5zbx\b|\bdcm\b|medal\s*silver|sterling\s*silver|sloane\s*silver/i, '#a2a3a5'],
  [/\bmbc\b|blade\s*silver|monumental\s*silver/i, '#a5a8ab'],
  [/\blmd\b|\b5lmd\b|skye\s*silver|silver\s*light/i, '#a1a9ba'],
  // Red — RSJ (5ZAU, Diamond/Topspeed/Dynamic Red).
  [/\brsj\b|\b5zau\b|diamond\s*red|topspeed\s*red|dynamic\s*red|flamme\s*red|flame\s*red|dinamik\s*kırmızı|dinamik\s*kirmizi/i, '#82222b'],
  // Orange — NFZ (Fizzy/Bubble/Volcano Orange); NSD (Horizon Orange).
  [/\bnfz\b|fizzy\s*orange|bubble\s*orange|volcano\s*orange|volkan\s*turuncu/i, '#e35c1a'],
  [/\bnsd\b|horizon\s*orange|hoxton\s*orange/i, '#9e532a'],
  // Blue — JSO (Brighton Blue Metallic), JAY (Holborn Blue), JSM (Brixton/Surfing Blue).
  [/\bjso\b|brighton\s*blue|st\.?\s*moritz\s*blue|battersea\s*blue/i, '#2883ae'],
  [/\bjay\b|holborn\s*blue/i, '#1b8eb2'],
  [/\bjsm\b|brixton\s*blue|surfing\s*blue/i, '#266c93'],
  [/\bjsj\b|regal\s*blue|laser\s*blue|como\s*blue|marina\s*blue/i, '#315886'],
  // Green — GWH (Hunter Green Satin; sampled from MG4 press image), GCX
  // (Lizard/Track Green chip), GCL (Stone Green; no verified source yet).
  [/\bgwh\b|hunter\s*green/i, '#8a9f8c'],
  [/\bgcx\b|lizard\s*green|track\s*green/i, '#87ae5b'],
  [/\bgcl\b|stone\s*green/i, '#7c8577'],
  [/\bgdg\b|racing\s*green|yarış\s*yeşili|yaris\s*yesili/i, '#2f5d45'],
  // Grey variants are matched before the plain grey/blue/red rules.
  [/gümüş\s*gri|gumus\s*gri|silver\s*grey|silver\s*gray/i, '#a2a3a5'],
  [/açık\s*gri|acik\s*gri|light\s*grey|light\s*gray/i, '#a2a3a5'],
  [/koyu\s*gri|dark\s*grey|dark\s*gray/i, '#585352'],
  [/metalik\s*gri|metalik\s*gray|metallic\s*grey|metallic\s*gray/i, '#818688'],
  // Generic names (demo cars use Turkish Beyaz/Mavi/Kırmızı).
  [/beyaz|white/i, '#dfe2de'],
  [/siyah|black/i, '#303133'],
  [/gri|gray|grey/i, '#585352'],
  [/gümüş|gumus|silver/i, '#a2a3a5'],
  [/mavi|blue/i, '#2883ae'],
  [/lacivert|navy/i, '#1e3a8a'],
  [/turkuaz|turquoise|teal/i, '#14b8a6'],
  [/kırmızı|kirmizi|kızıl|kizil|red|scarlet|crimson|rosso/i, '#82222b'],
  [/bordo|burgundy|maroon/i, '#7d2b3b'],
  [/pembe|pink/i, '#ec4899'],
  [/yeşil|yesil|green/i, '#87ae5b'],
  [/sarı|sari|yellow/i, '#f5c542'],
  [/turuncu|orange/i, '#e35c1a'],
  [/mor|purple|violet/i, '#8b5cf6'],
  [/kahverengi|brown/i, '#8b5e3c'],
  [/bej|beige|cream|krem/i, '#d8c8a8'],
  [/antrasit|anthracite|füme|fume/i, '#3b4652'],
  [/altın|altin|gold/i, '#d4af37'],
  [/bronz|bronze/i, '#a97142'],
  [/şampanya|sampanya|champagne/i, '#c9b79c'],
];

export interface HsvColor {
  h: number;
  s: number;
  v: number;
}

export function isVehicleColorHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim());
}

export function normalizeVehicleColorHex(value: unknown): string | null {
  return isVehicleColorHex(value) ? value.trim().toLowerCase() : null;
}

/** Converts #rrggbb to HSV (h 0-360, s/v 0-1). */
export function hexToHsv(hex: string): HsvColor {
  const value = normalizeVehicleColorHex(hex) ?? '#9aa7b4';
  const r = parseInt(value.slice(1, 3), 16) / 255;
  const g = parseInt(value.slice(3, 5), 16) / 255;
  const b = parseInt(value.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === r) h = 60 * (((g - b) / delta) % 6);
    else if (max === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

/** Converts HSV (h 0-360, s/v 0-1) to #rrggbb. */
export function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(1, Math.max(0, s));
  const val = Math.min(1, Math.max(0, v));
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const channel = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** Best-effort hex for the iSmart colour name, with a neutral fallback. */
export function vehicleColorHex(colour?: string | null): string {
  if (!colour) return '#9aa7b4';
  const direct = colour.trim();
  if (/^#?[0-9a-f]{6}$/i.test(direct)) {
    return direct.startsWith('#') ? direct : `#${direct}`;
  }
  for (const [pattern, hex] of NAMED_COLORS) {
    if (pattern.test(colour)) return hex;
  }
  return '#9aa7b4';
}

/** Darker shade for the car gradient (amount 0–1). */
export function darken(hex: string, amount = 0.35): string {
  const value = hex.replace('#', '');
  if (value.length !== 6) return hex;
  const channels = [0, 2, 4].map((offset) => {
    const channel = parseInt(value.slice(offset, offset + 2), 16);
    return Math.max(0, Math.round(channel * (1 - amount)));
  });
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/** Readable foreground for a coloured button/car accent. */
export function contrastText(hex: string): string {
  const value = hex.replace('#', '');
  if (value.length !== 6) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#08110d' : '#ffffff';
}
