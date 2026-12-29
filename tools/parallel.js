// Runs the slow measurements side by side, each in its own thread. The numbers are the same as without.

import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { careers, firstLevels } from './careers.js';
import { compareGuns } from './guns.js';
import { simulate } from './simulate.js';

const JOBS = { simulate, careers, firstLevels, compareGuns };
const AT_ONCE = 4;

const waiting = [];
let busy = 0;

function startNext() {
  if (busy === AT_ONCE || !waiting.length) return;
  busy += 1;
  const { job, args, resolve, reject } = waiting.shift();
  const worker = new Worker(new URL(import.meta.url), { workerData: { job, args } });
  worker.once('message', resolve);
  worker.once('error', reject);
  worker.once('exit', (code) => {
    // Does nothing once there is a result.
    reject(new Error(`${job} ended with code ${code} and no result`));
    busy -= 1;
    startNext();
  });
}

/** Promises what the job with this name returns. Its arguments and result are copied between the threads. */
export function inThread(job, ...args) {
  return new Promise((resolve, reject) => {
    waiting.push({ job, args, resolve, reject });
    startNext();
  });
}

if (!isMainThread && workerData?.job) parentPort.postMessage(JOBS[workerData.job](...workerData.args));
