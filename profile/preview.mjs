// Local preview of README.md in light and dark at GitHub's profile README width.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const port = Number(process.env.PORT ?? 4173);

async function page() {
  const readme = await readFile(new URL('README.md', root), 'utf8');
  const column = (theme, bg, fg) => {
    const html = readme.replace(/<picture><source[^>]*>(<img [^>]*>)<\/picture>/g, (_, img) =>
      theme === 'dark' ? img.replace('-light.svg', '-dark.svg') : img,
    );
    return `<section style="background:${bg};color:${fg}"><h2>${theme}</h2><div>${html}</div></section>`;
  };
  return `<!doctype html><meta charset="utf-8"><title>Profile preview</title>
<style>body{margin:0;font-family:sans-serif;display:flex;flex-wrap:wrap}section{flex:1 0 894px;padding:24px 0}
h2,div{width:846px;margin:0 auto}p{margin:0 0 16px}img{max-width:100%;vertical-align:middle}</style>
${column('light', '#ffffff', '#1f2328')}${column('dark', '#0d1117', '#e6edf3')}`;
}

createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    const card = path.match(/^\/profile\/cards\/([a-z0-9-]+\.svg)$/);
    if (path === '/') res.writeHead(200, { 'content-type': 'text/html' }).end(await page());
    else if (card) res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(await readFile(new URL(`profile/cards/${card[1]}`, root)));
    else res.writeHead(404).end();
  } catch (error) {
    res.writeHead(500).end(error.message);
  }
}).listen(port, '127.0.0.1', () => console.log(`Preview: http://localhost:${port}`));
