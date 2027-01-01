// Runs the slow measurements side by side, each in its own thread. The numbers are the same as without.

import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { careers, firstLevels, practice } from './careers.js';
import { compareGuns } from './guns.js';
import { simulate } from './simulate.js';

const JOBS = { careers, firstLevels, compareGuns, simulate, practice }; // those that take longest first
const AT_ONCE = 4;

const waiting = [];
let busy = 0;

function startNext() {
  if (busy === AT_ONCE || !waiting.length) return;
  busy += 1;
  const order = Object.keys(JOBS);
  const [next] = [...waiting].sort((a, b) => order.indexOf(a.job) - order.indexOf(b.job));
  waiting.splice(waiting.indexOf(next), 1);
  const { job, args, resolve, reject } = next;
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
    setImmediate(startNext); // once all that is asked for together is here, so that the longest can go first
  });
}

if (!isMainThread && workerData?.job) parentPort.postMessage(JOBS[workerData.job](...workerData.args));
