// Runs the slow measurements at the same time, each in its own thread. The numbers are the same as without.

import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { careers } from './careers.js';
import { compareGuns } from './guns.js';
import { simulate } from './simulate.js';

const JOBS = { simulate, careers, compareGuns };

/** Promises what the job with this name returns. Its arguments and result are copied between the threads. */
export function inThread(job, ...args) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { job, args } });
    worker.once('message', resolve);
    worker.once('error', reject);
    // Does nothing once there is a result.
    worker.once('exit', (code) => reject(new Error(`${job} ended with code ${code} and no result`)));
  });
}

if (!isMainThread && workerData?.job) parentPort.postMessage(JOBS[workerData.job](...workerData.args));
