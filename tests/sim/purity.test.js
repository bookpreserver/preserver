import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// A dot only counts when a property follows it, so prose ending in "window." passes.
const IMPURE = /\b(?:window|document)\??\.(?=[\w$])|\blocalStorage\b|\bDate\.now\b|\bMath\.random\b/;

const root = fileURLToPath(new URL('../../', import.meta.url));

function sources(dir) {
  if (!existsSync(root + dir)) return [];
  return readdirSync(root + dir, { recursive: true })
    .filter((name) => name.endsWith('.js'))
    .map((name) => `${dir}/${name}`);
}

test('the pattern matches page code and not prose', () => {
  for (const code of ['window.innerWidth', 'document.body', 'window?.x', 'localStorage', 'Date.now()', 'Math.random()']) {
    assert.match(code, IMPURE);
  }
  for (const prose of ['Smashes a window.', 'A forged document. Sells well.', 'window seat']) {
    assert.doesNotMatch(prose, IMPURE);
  }
});

test('src/sim, src/data and src/state never touch the page, the clock or Math.random', () => {
  const files = ['src/sim', 'src/data', 'src/state'].flatMap(sources);
  assert.ok(files.length > 0, 'found no source files to check');
  const offences = files.flatMap((file) => {
    const found = readFileSync(root + file, 'utf8').match(IMPURE);
    return found ? [`${file}: ${found[0]}`] : [];
  });
  assert.deepEqual(offences, []);
});
