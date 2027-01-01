// `npm run test:balance -- --test-name-pattern="run length"`. Node only takes options that come before the files, and npm
// puts them last.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const files = fileURLToPath(new URL('../tests/sim/balance*.test.js', import.meta.url));
const { status } = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), files], { stdio: 'inherit' });
process.exitCode = status ?? 1;
