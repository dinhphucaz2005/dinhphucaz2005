// Fetched data, or clearly labelled sample data, plus streak and language maths.
import { readFile } from 'node:fs/promises';

/** Small seeded generator, so renders are identical from run to run. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleData() {
  const rnd = random(7);
  const start = Date.UTC(2025, 11, 28); // a Sunday
  const weeks = Array.from({ length: 52 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const level = rnd() < 0.4 ? 0 : 1 + Math.floor(rnd() * 4);
      const date = new Date(start + (w * 7 + d) * 864e5).toISOString().slice(0, 10);
      return { date, weekday: d, level, count: level * 2 };
    }),
  );
  return {
    sample: true,
    commits: 640,
    pullRequests: 38,
    issues: 12,
    stars: 9,
    repos: 14,
    followers: 6,
    total: weeks.flat().reduce((s, d) => s + d.count, 0),
    weeks,
    languages: { 'C++': 520, QML: 180, Go: 120, Swift: 90, Shell: 50, Python: 40 },
  };
}

export async function loadData() {
  try {
    return { sample: false, ...JSON.parse(await readFile(new URL('data/github.json', import.meta.url))) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return sampleData();
  }
}

export function streaks(days) {
  let longest = { length: 0 };
  let run = 0;
  days.forEach((day, i) => {
    run = day.count > 0 ? run + 1 : 0;
    if (run > longest.length) longest = { length: run, from: i - run + 1, to: i };
  });
  // A day that is not over yet does not break the current streak.
  let end = days.length - 1;
  if (end >= 0 && days[end].count === 0) end -= 1;
  let start = end;
  while (start >= 0 && days[start].count > 0) start -= 1;
  const length = end - start;
  return { longest, current: length ? { length, from: start + 1, to: end } : { length: 0 } };
}

/** Top languages as whole percentages that add up to exactly 100. */
export function languageShares(languages, limit = 5) {
  const sorted = Object.entries(languages).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = sorted.reduce((s, [, v]) => s + v, 0);
  if (!total) return [];
  const top = sorted.slice(0, limit);
  const rest = sorted.slice(limit).reduce((s, [, v]) => s + v, 0);
  if (rest) top.push(['Other', rest]);
  const shares = top.map(([name, v]) => ({ name, exact: (v / total) * 100 }));
  shares.forEach((s) => (s.percent = Math.floor(s.exact)));
  let left = 100 - shares.reduce((s, x) => s + x.percent, 0);
  [...shares].sort((a, b) => (b.exact % 1) - (a.exact % 1)).forEach((s) => left-- > 0 && s.percent++);
  return shares;
}
