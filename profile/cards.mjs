// One function per card. Each takes the theme colours and returns an SVG string.
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { canvas, icon, rect, wrapText } from './lib.mjs';
import { languageShares, random, streaks } from './data.mjs';

const FULL = 1280;
const HALF = 630;

// ------------------------------------------------------------------- header
const GLYPHS = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01110', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00010 00100 01000 11111', 3: '11110 00001 00001 01110 00001 00001 11110',
  4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
  ' ': '00000 00000 00000 00000 00000 00000 00000', '-': '00000 00000 00000 11111 00000 00000 00000',
  '_': '00000 00000 00000 00000 00000 00000 11111',
};

const mix = (a, b, t) => {
  const p = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};

/** 40x40 shade indices: 0 is background, 1..7 are the accent shades. */
export async function photoGrid(photo, theme) {
  const path = fileURLToPath(new URL(`../${photo.file}`, import.meta.url));
  const meta = await sharp(path).metadata();
  const side = Math.round(Math.min(meta.width, meta.height) * (photo.crop?.size ?? 1));
  const left = Math.round((photo.crop?.x ?? 0) * (meta.width - side));
  const top = Math.round((photo.crop?.y ?? 0) * (meta.height - side));
  const SCALE = 10;
  const { data } = await sharp(path)
    .extract({ left, top, width: side, height: side })
    .resize(40 * SCALE, 40 * SCALE)
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  const lum = (x, y) => {
    const i = (y * 40 * SCALE + x) * 3;
    return (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  };
  // Background = the median brightness around the edge, so a thin frame in one corner does not count.
  const edge = [];
  for (let i = 8; i < 40 * SCALE - 8; i += 4) edge.push(lum(i, 8), lum(i, 391), lum(8, i), lum(391, i));
  const background = edge.sort((a, b) => a - b)[edge.length >> 1];

  return Array.from({ length: 40 }, (_, cy) =>
    Array.from({ length: 40 }, (_, cx) => {
      let sum = 0;
      let ink = 0;
      for (let y = 0; y < SCALE; y++) {
        for (let x = 0; x < SCALE; x++) {
          const v = lum(cx * SCALE + x, cy * SCALE + y);
          sum += v;
          if (Math.abs(v - background) > 0.25) ink++;
        }
      }
      // Line art: strength is how much of the cell the lines cover.
      if (photo.style === 'lineart') {
        const cover = ink / (SCALE * SCALE);
        return cover < 0.04 ? 0 : Math.min(7, 2 + Math.round(cover * 14));
      }
      // Photo: the background stays empty; light mode inks the shadows, dark mode the highlights.
      const v = sum / (SCALE * SCALE);
      if (Math.abs(v - background) < 0.08) return 0;
      return 1 + Math.round((theme === 'light' ? 1 - v : v) * 6);
    }),
  );
}

const NAME_AT = 4.2; // seconds: the wave plays first, then the name lights up
const WAVE_STEP = 0.2;

/**
 * A mirrored music waveform. Each column of squares is clipped by a bar whose height jumps
 * between odd row counts, so only whole squares ever show. Invisible on the finished card.
 */
function soundWave(c, { gx, gy, COLS, ROWS, P }) {
  const { tl } = c;
  const rnd = random(42);
  const frames = Math.round(NAME_AT / WAVE_STEP);
  const beat = Array.from({ length: frames }, (_, f) => (f % 3 === 0 ? 1 : 0.55 + rnd() * 0.3));
  let defs = '';
  let body = '';
  for (let x = 0; x < COLS; x++) {
    const shape = 0.35 + 0.65 * Math.abs(Math.sin(x * 0.27) * Math.cos(x * 0.11 + 0.6));
    const keys = beat.map((b, f) => {
      const rows = Math.max(1, Math.min(ROWS, Math.round(ROWS * shape * b * (0.55 + rnd() * 0.75))));
      const odd = rows % 2 ? rows : rows - 1;
      return `${tl.pct(f * WAVE_STEP)}{transform:scaleY(${((odd * P) / (ROWS * P - 3)).toFixed(3)})}`;
    });
    tl.add(
      `bar${x}`,
      `@keyframes bar${x}{${keys.join('')}100%{transform:scaleY(.09)}}.bar${x}{animation:bar${x} ${tl.duration}s step-end infinite;transform-box:fill-box;transform-origin:center}`,
    );
    defs += `<clipPath id="wave${x}"><rect class="bar${x}" x="${gx + x * P}" y="${gy}" width="13" height="${ROWS * P - 3}"/></clipPath>`;
    let column = '';
    for (let y = 0; y < ROWS; y++) {
      const far = Math.abs(y - (ROWS - 1) / 2);
      column += rect(gx + x * P, gy + y * P, 13, 13, c.colors.squares[far < 2 ? 4 : far < 4 ? 3 : 2]);
    }
    body += `<g clip-path="url(#wave${x})">${column}</g>`;
  }
  tl.add(
    'wave',
    `@keyframes wave{0%,${tl.pct(NAME_AT - 0.3)}{opacity:1}${tl.pct(NAME_AT + 0.2)},${tl.pct(tl.duration - 0.3)}{opacity:0}100%{opacity:1}}.wave{animation:wave ${tl.duration}s linear infinite}`,
  );
  return `<defs>${defs}</defs><g class="wave" opacity="0">${body}</g>`;
}

/** Video player strip: a play mark and a timeline that fills once per loop. */
function playerBar(c, { x, y, width }) {
  const { tl, colors } = c;
  const count = 46;
  const pitch = (width - 30) / count;
  let out = `<path d="M${x} ${y}l16 9-16 9z" fill="${colors.squares[3]}"/>`;
  for (let i = 0; i < count; i++) {
    const px = x + 30 + i * pitch;
    const at = 0.2 + (i / count) * (tl.clearAt - 0.6);
    out += rect(px, y + 4, pitch - 3, 10, colors.squares[0], '', 2);
    out += tl.wrap('fade', at, rect(px, y + 4, pitch - 3, 10, colors.squares[3], '', 2));
  }
  return out;
}

export async function header({ config, colors, theme }) {
  const c = canvas(FULL, 420, colors, 14);
  const sq = colors.squares;
  const shades = [sq[1], mix(sq[1], sq[2], 0.5), sq[2], mix(sq[2], sq[3], 0.5), sq[3], mix(sq[3], sq[4], 0.5), sq[4]];

  const face = await photoGrid(config.photo, theme);
  face.forEach((row, y) =>
    row.forEach((level, x) => {
      const cell = rect(30 + x * 9, 30 + y * 9, 7.6, 7.6, level ? shades[level - 1] : sq[0]);
      if (level) c.push(rect(30 + x * 9, 30 + y * 9, 7.6, 7.6, sq[0]));
      c.push(level ? c.tl.wrap('pop', 0.1 + (x + y) * 0.022 + ((x * 7 + y * 3) % 5) * 0.03, cell) : cell);
    }),
  );

  const name = [...config.name.toUpperCase()].slice(0, 8);
  const unknown = name.find((ch) => !GLYPHS[ch]);
  if (unknown) throw new Error(`The header font has no "${unknown}". Use A-Z, 0-9, space, - or _ in "name".`);
  const COLS = 49;
  const ROWS = 11;
  const P = 16;
  const gx = 436;
  const gy = 60;
  const offset = Math.floor((COLS - (name.length * 6 - 1)) / 2);
  const lit = new Set();
  name.forEach((ch, i) =>
    GLYPHS[ch].split(' ').forEach((bits, y) =>
      [...bits].forEach((bit, x) => bit === '1' && lit.add(`${offset + i * 6 + x},${y + 2}`)),
    ),
  );

  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      const [px, py] = [gx + x * P, gy + y * P];
      c.push(rect(px, py, 13, 13, sq[0]));
      if (lit.has(`${x},${y}`)) {
        c.push(c.tl.wrap('pop', NAME_AT + (x - offset) * 0.045 + y * 0.012, rect(px, py, 13, 13, sq[3])));
      }
    }
  }
  c.push(soundWave(c, { gx, gy, COLS, ROWS, P }), playerBar(c, { x: gx, y: gy + ROWS * P + 14, width: COLS * P - 3 }));

  // Soft light sweeping across the finished name.
  c.tl.add(
    'sweep',
    `@keyframes sweep{0%,${c.tl.pct(6.6)}{transform:translateX(0);opacity:1}${c.tl.pct(8.4)}{transform:translateX(${COLS * P + 160}px);opacity:1}${c.tl.pct(8.45)},100%{transform:translateX(0);opacity:0}}.sweep{animation:sweep ${c.tl.duration}s ease-in-out infinite}`,
  );
  c.push(
    `<defs><linearGradient id="light"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
      `<clipPath id="name">${[...lit].map((k) => k.split(',').map(Number)).map(([x, y]) => rect(gx + x * P, gy + y * P, 13, 13, '#000')).join('')}</clipPath></defs>` +
      `<g clip-path="url(#name)"><rect class="sweep" opacity="0" x="${gx - 160}" y="${gy}" width="160" height="${ROWS * P}" fill="url(#light)"/></g>`,
  );

  const mid = gx + (COLS * P - 3) / 2;
  const roleSize = Math.min(28, Math.floor((COLS * P) / (config.role.length * 0.6)));
  c.push(
    c.tl.wrap('fade', 3.4, c.text(mid, 318, config.role, { size: roleSize, bold: true, anchor: 'middle' })),
    c.tl.wrap('fade', 3.7, c.text(mid, 362, config.location, { size: 22, fill: colors.sub, anchor: 'middle' })),
  );
  return c.svg(`${config.name}, ${config.role}, ${config.location}`);
}

// -------------------------------------------------------------------- about
export const commitHash = ({ message, date }) =>
  createHash('sha1').update(`${date}\n${message}`).digest('hex').slice(0, 7);

export async function about({ config, colors }) {
  const commits = config.about;
  const c = canvas(FULL, 110 + commits.length * 64, colors, 11);
  const step = 0.55;
  c.push(c.text(40, 52, '$ git log --graph', { size: 24, bold: true }));
  commits.forEach((commit, i) => {
    const y = 104 + i * 64;
    const at = 0.4 + i * step;
    if (i < commits.length - 1) c.push(c.tl.wrap('grow', at + 0.15, rect(53, y, 4, 64, colors.squares[2], '', 1)));
    c.push(c.tl.wrap('pop', at, rect(45, y - 10, 20, 20, colors.squares[i === 0 ? 4 : 3])));
    const head = i === 0 ? '(HEAD -> main) ' : '';
    const room = 76 - head.length;
    const message = commit.message.length > room ? `${commit.message.slice(0, room - 3)}...` : commit.message;
    const x = 210 + head.length * 12;
    c.push(
      c.tl.wrap(
        'slide',
        at + 0.1,
        c.text(90, y + 7, commitHash(commit), { fill: colors.squares[3], bold: true }) +
          (head ? c.text(210, y + 7, head, { fill: colors.squares[3], bold: true }) : '') +
          c.text(x, y + 7, message) +
          c.text(FULL - 40, y + 7, commit.date, { fill: colors.sub, anchor: 'end' }),
      ),
    );
  });
  return c.svg(`About: ${commits.map((x) => `${x.message} (${x.date})`).join('; ')}`);
}

// -------------------------------------------------------------------- stack
export async function stack({ config, colors }) {
  const tools = config.stack.slice(0, 16);
  const rows = Math.ceil(tools.length / 8);
  const c = canvas(FULL, 32 + rows * 152, colors, 11);
  tools.forEach((tool, i) => {
    const inRow = Math.min(8, tools.length - Math.floor(i / 8) * 8);
    const x = 27 + (8 - inRow) * 77.5 + (i % 8) * 155; // centre a short last row
    const y = 24 + Math.floor(i / 8) * 152;
    c.push(
      c.tl.wrap(
        'flip',
        0.2 + i * 0.13,
        rect(x, y, 141, 136, colors.squares[0], '', 16) +
          icon(tool.icon, x + 44.5, y + 22, 52, colors.text) +
          c.text(x + 70.5, y + 112, tool.name, { size: 18, anchor: 'middle', bold: true }),
      ),
    );
  });
  return c.svg(`Stack: ${tools.map((t) => t.name).join(', ')}`);
}

// -------------------------------------------------------------------- stats
export async function stats({ data, colors }) {
  const c = canvas(HALF, 400, colors, 12);
  const items = [
    ['Commits', data.commits],
    ['PRs', data.pullRequests],
    ['Issues', data.issues],
    ['Stars', data.stars],
    ['Repos', data.repos],
  ];
  c.push(c.text(30, 46, 'Stats', { size: 24, bold: true }));
  items.forEach(([label, value], i) => {
    const x = 45 + i * 115;
    const blocks = value > 0 ? Math.max(1, Math.min(13, Math.round(Math.log10(value + 1) * 4))) : 0;
    c.push(rect(x, 340, 80, 6, colors.squares[0], '', 2));
    for (let b = 0; b < blocks; b++) {
      const fill = colors.squares[1 + Math.min(3, Math.floor((b * 4) / blocks))];
      c.push(c.tl.wrap('drop', 0.3 + i * 0.18 + b * 0.13, rect(x + 10, 320 - b * 18, 60, 15, fill, '', 4)));
    }
    c.push(
      c.tl.wrap('fade', 0.5 + i * 0.18 + blocks * 0.13, c.text(x + 40, 326 - blocks * 18, String(value), { size: 24, bold: true, anchor: 'middle' })),
      c.text(x + 40, 374, label, { size: 17, fill: colors.sub, anchor: 'middle' }),
    );
  });
  return c.svg(`Stats: ${items.map(([l, v]) => `${v} ${l}`).join(', ')}${data.sample ? ' (sample data)' : ''}`, { sample: data.sample });
}

// ---------------------------------------------------------------- languages
export async function languages({ data, colors }) {
  const c = canvas(HALF, 400, colors, 12);
  const sq = colors.squares;
  const palette = [sq[4], sq[3], sq[2], sq[1], colors.sub, colors.border];
  const shares = languageShares(data.languages);
  c.push(c.text(30, 46, 'Languages', { size: 24, bold: true }));
  const cells = shares.flatMap((s, i) => Array(s.percent).fill(palette[i]));
  for (let i = 0; i < 100; i++) {
    const x = 30 + (i % 10) * 31;
    const y = 68 + Math.floor(i / 10) * 31;
    c.push(rect(x, y, 27, 27, sq[0]));
    if (cells[i]) c.push(c.tl.wrap('pop', 0.2 + i * 0.035, rect(x, y, 27, 27, cells[i])));
  }
  shares.forEach((share, i) => {
    const y = 100 + i * 48;
    c.push(
      c.tl.wrap(
        'slide',
        0.6 + i * 0.45,
        rect(360, y - 15, 18, 18, palette[i]) +
          c.text(390, y, share.name.slice(0, 13), { size: 19 }) +
          c.text(600, y, `${share.percent}%`, { size: 19, bold: true, anchor: 'end' }),
      ),
    );
  });
  if (!shares.length) c.push(c.text(360, 100, 'No code yet', { fill: colors.sub }));
  return c.svg(`Languages: ${shares.map((s) => `${s.name} ${s.percent}%`).join(', ')}${data.sample ? ' (sample data)' : ''}`, { sample: data.sample });
}

// ------------------------------------------------------------------- streak
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

export async function streak({ data, colors }) {
  const c = canvas(FULL, 290, colors, 14);
  const days = data.weeks.flat();
  const { longest, current } = streaks(days);
  const range = (s) => (s.length ? `${day(days[s.from].date)} - ${day(days[s.to].date)}` : 'no active days');
  c.push(c.text(30, 46, 'Contributions, last year', { size: 24, bold: true }));

  const P = 17;
  const stepPerDay = Math.min(0.15, 5 / Math.max(1, longest.length));
  let index = 0;
  data.weeks.forEach((week, w) => {
    week.forEach((d) => {
      const x = 30 + w * P;
      const y = 92 + d.weekday * P;
      c.push(c.tl.wrap('pop', 0.1 + w * 0.035 + d.weekday * 0.03, rect(x, y, 14, 14, colors.squares[d.level])));
      if (longest.length && index >= longest.from && index <= longest.to) {
        c.push(
          c.tl.wrap(
            'pop',
            2.8 + (index - longest.from) * stepPerDay,
            rect(x, y, 14, 14, colors.squares[4], `stroke="${colors.text}" stroke-width="2"`),
          ),
        );
      }
      index++;
    });
    const first = week[0].date;
    if (w < data.weeks.length - 2 && Number(first.slice(8, 10)) <= 7) {
      c.push(c.text(30 + w * P, 80, MONTHS[Number(first.slice(5, 7)) - 1], { size: 13, fill: colors.sub }));
    }
  });
  c.push(c.text(30, 250, 'Outlined squares: longest streak', { size: 15, fill: colors.sub }));

  const blocks = [
    ['Total contributions', String(data.total), days.length ? `${day(days[0].date)} - ${day(days.at(-1).date)}` : ''],
    ['Current streak', `${current.length} days`, range(current)],
    ['Longest streak', `${longest.length} days`, range(longest)],
  ];
  blocks.forEach(([label, value, note], i) => {
    const y = 72 + i * 72;
    c.push(
      c.tl.wrap(
        'slide',
        1.6 + i * 0.5,
        c.text(960, y, label, { size: 15, fill: colors.sub }) +
          c.text(960, y + 30, value, { size: 28, bold: true }) +
          c.text(960, y + 49, note, { size: 13, fill: colors.sub }),
      ),
    );
  });
  return c.svg(
    `${data.total} contributions, current streak ${current.length} days, longest streak ${longest.length} days${data.sample ? ' (sample data)' : ''}`,
    { sample: data.sample },
  );
}

// ----------------------------------------------------------------- projects
export async function projectsHeading({ config, colors }) {
  const c = canvas(FULL, 100, colors, 10);
  for (let i = 0; i < 4; i++) c.push(c.tl.wrap('pop', 0.2 + i * 0.12, rect(40 + i * 32, 38, 24, 24, colors.squares[i + 1])));
  c.push(c.tl.wrap('slide', 0.7, c.text(190, 61, 'Projects', { size: 32, bold: true })));
  c.push(c.tl.wrap('fade', 1.1, c.text(FULL - 40, 58, `${config.projects.length} things I work on or with`, { fill: colors.sub, anchor: 'end' })));
  return c.svg('Projects');
}

const LANGUAGE_COLORS = { 'C++': '#f34b7d', C: '#555555', Go: '#00ADD8', Swift: '#F05138', Python: '#3572A5', Shell: '#89e051', QML: '#44a51c', Lua: '#000080', Rust: '#dea584', JavaScript: '#f1e05a', TypeScript: '#3178c6', Kotlin: '#A97BFF' };

export async function project({ project: p, colors }) {
  const c = canvas(HALF, 270, colors, 11);
  const nameSize = Math.min(30, Math.floor(490 / (p.name.length * 0.6)));
  c.push(c.tl.wrap('slide', 0.2, c.text(30, 56, p.name, { size: nameSize, bold: true })));
  for (let i = 0; i < 3; i++) c.push(c.tl.wrap('pop', 0.4 + i * 0.12, rect(540 + i * 22, 34, 16, 16, colors.squares[i + 2])));
  wrapText(p.description, 48, 3).forEach((line, i) =>
    c.push(c.tl.wrap('fade', 0.7 + i * 0.25, c.text(30, 104 + i * 30, line, { size: 19, fill: colors.sub }))),
  );
  c.push(
    c.tl.wrap(
      'fade',
      1.6,
      rect(30, 224, 16, 16, LANGUAGE_COLORS[p.language] ?? colors.squares[3]) + c.text(56, 238, p.language, { size: 18 }),
    ),
  );
  let right = HALF - 30;
  [...p.tags].reverse().forEach((tag, i) => {
    const w = tag.length * 9.6 + 24;
    right -= w;
    c.push(c.tl.wrap('pop', 2.2 - i * 0.2, rect(right, 216, w, 32, colors.squares[0], '', 8) + c.text(right + w / 2, 237, tag, { size: 16, anchor: 'middle' })));
    right -= 10;
  });
  return c.svg(`${p.name}: ${p.description}`);
}

// ------------------------------------------------------------ links, footer
export async function link({ link: l, colors }) {
  const c = canvas(300, 90, colors, 10);
  const size = 20;
  const width = 34 + 14 + l.label.length * size * 0.6;
  const x = (300 - width) / 2;
  c.push(
    c.tl.wrap('pop', 0.2, icon(l.icon, x, 28, 34, colors.squares[3])),
    c.tl.wrap('slide', 0.5, c.text(x + 48, 52, l.label, { size, bold: true })),
  );
  for (let i = 0; i < 12; i++) c.push(c.tl.wrap('pop', 0.8 + i * 0.07, rect(78 + i * 12, 72, 8, 8, colors.squares[1 + (i % 4)])));
  return c.svg(l.label);
}

export async function footer({ colors }) {
  const c = canvas(FULL, 180, colors, 11);
  c.push(c.tl.wrap('fade', 0.3, c.text(40, 52, '$ git push origin main', { size: 24, bold: true })));
  const count = 48;
  for (let i = 0; i < count; i++) {
    const x = 40 + i * 25;
    c.push(rect(x, 78, 21, 30, colors.squares[0], '', 5));
    c.push(c.tl.wrap('pop', 1 + i * 0.07, rect(x, 78, 21, 30, colors.squares[1 + Math.floor((i * 4) / count)], '', 5)));
  }
  c.push(c.tl.wrap('fade', 4.6, c.text(40, 150, 'Everything up-to-date', { size: 22, fill: colors.sub })));
  return c.svg('git push origin main: Everything up-to-date');
}
