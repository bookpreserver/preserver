// Serves the repo and opens the game in a browser.

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

export const KEY = 'preserver.v2';
export const SIZES = [{ width: 375, height: 812 }, { width: 1280, height: 800 }];

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.txt': 'text/plain',
};

async function serve() {
  const server = createServer(async ({ url }, response) => {
    const path = normalize(decodeURIComponent(new URL(url, 'http://localhost').pathname));
    const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
    try {
      const content = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return server;
}

/**
 * Opens the game. `state` is a save to start from, as an object or as text; it is only put in storage
 * when there is none yet, so it survives reloads and further tabs. `init` runs in every page first.
 * `problems` collects console errors, failed loads and requests to other sites.
 */
export async function open({ width, height, state, query = '', init, scale = 1, reducedMotion }) {
  const server = await serve();
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: width < 600, reducedMotion });
  context.setDefaultTimeout(5000);

  const origin = `http://127.0.0.1:${server.address().port}`;
  const problems = [];
  context.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  context.on('weberror', (error) => problems.push(String(error.error())));
  context.on('request', (request) => { if (!request.url().startsWith(origin)) problems.push(`request to ${request.url()}`); });

  if (state) {
    const save = typeof state === 'string' ? state : JSON.stringify(state);
    await context.addInitScript(({ key, text }) => {
      if (location.protocol !== 'about:' && localStorage.getItem(key) === null) localStorage.setItem(key, text);
    }, { key: KEY, text: save });
  }
  if (init) await context.addInitScript(init);

  const page = await context.newPage();
  await page.goto(`${origin}/${query}`);
  const close = async () => {
    await browser.close();
    server.closeAllConnections();
    await new Promise((resolve) => { server.close(resolve); });
  };
  return { page, close, problems };
}

/** What is in the save right now. */
export const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
