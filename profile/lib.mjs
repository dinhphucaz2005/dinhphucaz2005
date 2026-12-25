// Shared pieces: looping animations, embedded fonts, icons and the card frame.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const n = (v) => Math.round(v * 100) / 100;

export const rect = (x, y, w, h, fill, extra = '', r = Math.min(w, h) * 0.22) =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="${fill}" ${extra}/>`;

// ---------------------------------------------------------------- animation
// Every animation shares one loop length, so delays are baked into the keyframe
// percentages. The un-animated style is always the finished card.
export function timeline(duration) {
  const rules = new Map();
  const pct = (t) => `${n(Math.min(100, Math.max(0, (t / duration) * 100)))}%`;
  const clearAt = duration - 1.1;

  function add(name, css) {
    if (!rules.has(name)) rules.set(name, css);
    return name;
  }

  // Hidden until `at`, shown, held, cleared near the end of the loop.
  function enter(kind, at) {
    const t = Math.round(at * 20) / 20;
    const out = clearAt + Math.min(t * 0.08, 0.5);
    const hidden = {
      pop: 'opacity:0;transform:scale(.2)',
      fade: 'opacity:0',
      drop: 'opacity:0;transform:translateY(-60px)',
      flip: 'opacity:0;transform:scaleX(0)',
      grow: 'opacity:0;transform:scaleY(0)',
      slide: 'opacity:0;transform:translateX(-16px)',
    }[kind];
    const shown = 'opacity:1;transform:none';
    const name = `${kind}${Math.round(t * 100)}`;
    add(
      name,
      `@keyframes ${name}{0%,${pct(t)}{${hidden}}${pct(t + 0.4)},${pct(out)}{${shown}}${pct(out + 0.4)},100%{${hidden}}}` +
        `.${name}{animation:${name} ${duration}s ease-out infinite;transform-box:fill-box;transform-origin:${kind === 'grow' ? 'top' : 'center'}}`,
    );
    return name;
  }

  return {
    duration,
    clearAt,
    pct,
    add,
    enter,
    wrap: (kind, at, body) => `<g class="${enter(kind, at)}">${body}</g>`,
    css: () =>
      `${[...rules.values()].join('')}@media (prefers-reduced-motion:reduce){*{animation:none!important}}`,
  };
}

// -------------------------------------------------------------------- fonts
const fontDir = require.resolve('@fontsource/jetbrains-mono/package.json').replace('package.json', 'files/');
const fontFiles = new Map();

function fontSubset(code) {
  if (code <= 0xff || (code >= 0x2000 && code <= 0x206f)) return 'latin';
  if ([0x102, 0x103, 0x110, 0x111, 0x128, 0x129, 0x168, 0x169, 0x1a0, 0x1a1, 0x1af, 0x1b0].includes(code)) return 'vietnamese';
  if ((code >= 0x300 && code <= 0x323) || (code >= 0x1ea0 && code <= 0x1ef9)) return 'vietnamese';
  return 'latin-ext';
}

async function fontFaces(texts) {
  const faces = [];
  for (const weight of [400, 700]) {
    const groups = {};
    for (const c of texts[weight]) (groups[fontSubset(c.codePointAt(0))] ??= new Set()).add(c);
    for (const [subset, chars] of Object.entries(groups)) {
      const file = `jetbrains-mono-${subset}-${weight}-normal.woff2`;
      if (!fontFiles.has(file)) fontFiles.set(file, await readFile(fontDir + file));
      const small = await subsetFont(fontFiles.get(file), [...chars].sort().join(''), { targetFormat: 'woff2' });
      faces.push(
        `@font-face{font-family:'JB-${subset}';font-weight:${weight};src:url(data:font/woff2;base64,${small.toString('base64')}) format('woff2')}`,
      );
    }
  }
  return faces.join('');
}

// -------------------------------------------------------------------- icons
const lineIcons = {
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2c6 6 6 14 0 20M12 2c-6 6-6 14 0 20"/>',
  email: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 7 9 7 9-7"/>',
  linkedin: '<rect x="2" y="2" width="20" height="20" rx="3"/><path d="M7 10v7M7 7v.01M12 17v-7M12 13c0-4 5-4 5 0v4"/>',
  code: '<path d="m8 6-6 6 6 6M16 6l6 6-6 6"/>',
};

export function icon(slug, x, y, size, color) {
  const found = simpleIcons[`si${slug.charAt(0).toUpperCase()}${slug.slice(1)}`];
  const at = `transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})"`;
  if (found) return `<path ${at} d="${found.path}" fill="${color}"/>`;
  return `<g ${at} fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${lineIcons[slug] ?? lineIcons.code}</g>`;
}

// --------------------------------------------------------------------- card
export function canvas(width, height, colors, duration = 12) {
  const texts = { 400: '', 700: '' };
  const tl = timeline(duration);
  const parts = [];

  function text(x, y, value, { size = 20, fill = colors.text, bold = false, anchor = 'start', extra = '' } = {}) {
    texts[bold ? 700 : 400] += value;
    return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${fill}" font-weight="${bold ? 700 : 400}" text-anchor="${anchor}" ${extra}>${esc(value)}</text>`;
  }

  async function svg(label, { sample = false } = {}) {
    if (sample) {
      parts.push(
        rect(width - 148, 14, 132, 26, colors.card, `stroke="${colors.border}"`, 6),
        text(width - 82, 32, 'Sample data', { size: 14, fill: colors.sub, anchor: 'middle' }),
      );
    }
    const faces = await fontFaces(texts);
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">` +
      `<title>${esc(label)}</title>` +
      `<style>${faces}text{font-family:'JB-latin','JB-latin-ext','JB-vietnamese',monospace;white-space:pre}${tl.css()}</style>` +
      rect(1, 1, width - 2, height - 2, colors.card, `stroke="${colors.border}" stroke-width="2"`, 18) +
      parts.join('') +
      `</svg>\n`
    );
  }

  return { width, height, colors, tl, text, svg, push: (...p) => parts.push(...p) };
}

/** Break text into lines of at most `max` characters; the last line gets "..." if cut. */
export function wrapText(value, max, maxLines) {
  const lines = [''];
  for (const word of value.split(/\s+/)) {
    const line = lines[lines.length - 1];
    if (line && line.length + 1 + word.length > max) lines.push(word);
    else lines[lines.length - 1] = line ? `${line} ${word}` : word;
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, max - 3)}...`;
  }
  return lines.map((l) => (l.length > max ? `${l.slice(0, max - 3)}...` : l));
}
