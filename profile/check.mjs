// Fails if a card is not a valid, self-contained SVG, or if README.md points at a missing file.
import { readdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const dir = new URL('profile/cards/', root);
const files = (await readdir(dir)).filter((f) => f.endsWith('.svg'));
const problems = [];

for (const file of files) {
  const svg = await readFile(new URL(file, dir));
  try {
    await sharp(svg).png().toBuffer(); // librsvg parses the XML strictly
  } catch (error) {
    problems.push(`${file}: ${error.message}`);
  }
  const text = svg.toString();
  if (/<script|<foreignObject|:hover|\son\w+=|(href|src)="(?!#)|url\((?!#|data:)|@import/i.test(text)) {
    problems.push(`${file}: contains a script, hover or outside reference`);
  }
}

const readme = await readFile(new URL('README.md', root), 'utf8');
for (const [, path] of readme.matchAll(/(?:src|srcset)="([^"]+)"/g)) {
  if (!files.includes(path.replace('profile/cards/', ''))) problems.push(`README.md: missing ${path}`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${files.length} SVG cards are valid; README.md links resolve.`);
