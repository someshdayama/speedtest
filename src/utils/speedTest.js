/**
 * @file speedTest.js
 * Main-thread interface to the speed test Web Worker.
 *
 * Manages a single worker instance — calling startSpeedTest while one is
 * already running will terminate the old one first (safe reset).
 *
 * Security:
 *  - Validates every inbound worker message against MSG allow-list.
 *  - Callbacks are invoked only for known message types.
 */

import { MSG, STATUS, TIMEOUTS } from '../constants.js';
import SpeedTestWorker from './speedTest.worker.js?worker&inline';

/** @type {Worker | null} */
let activeWorker = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let watchdog = null;

const clearWatchdog = () => {
  clearTimeout(watchdog);
  watchdog = null;
};

/**
 * @typedef {Object} SpeedTestCallbacks
 * @property {(status: string)  => void} onStatus
 * @property {(ping: number, jitter: number) => void} onPing
 * @property {(speed: number)   => void} onDownloadProgress
 * @property {(speed: number, loadedPing: number, limited: boolean) => void} onDownloadComplete
 * @property {(speed: number)   => void} onUploadProgress
 * @property {(speed: number, loadedPing: number, limited: boolean) => void} onUploadComplete
 * @property {(err: Error) => void} onError
 */

/**
 * Start a new speed test. Terminates any existing run first.
 * @param {SpeedTestCallbacks} callbacks
 */
export const startSpeedTest = (callbacks) => {
  stopSpeedTest();

  let worker;
  try {
    worker = new SpeedTestWorker();
  } catch {
    callbacks.onError(new Error('This browser couldn’t start the test. Reload the page and try again.'));
    return;
  }
  activeWorker = worker;

  let done = false;
  const fail = (err) => {
    if (done) return;
    done = true;
    clearWatchdog();
    callbacks.onError(err);
  };
  // A run that goes silent (frozen tab, hung request, crashed worker) must
  // not leave the UI spinning forever.
  const arm = () => {
    clearWatchdog();
    watchdog = setTimeout(() => {
      if (activeWorker !== worker) return;
      fail(new Error('The test stopped responding. Check your connection and try again.'));
    }, TIMEOUTS.WATCHDOG);
  };
  arm();

  worker.onmessage = ({ data }) => {
    if (activeWorker !== worker || done) return;
    if (!data || typeof data.type !== 'string') return;
    const finished = data.type === MSG.STATUS && data.message === STATUS.FINISHED;
    if (finished || data.type === MSG.UPLOAD_COMPLETE) clearWatchdog();
    else arm();
    if (finished) done = true;

    switch (data.type) {
      case MSG.STATUS:
        callbacks.onStatus(data.message);
        break;
      case MSG.PING_RESULT:
        callbacks.onPing(data.ping, data.jitter);
        break;
      case MSG.DOWNLOAD_PROGRESS:
        callbacks.onDownloadProgress(data.speed);
        break;
      case MSG.DOWNLOAD_COMPLETE:
        callbacks.onDownloadComplete(data.speed, data.loadedPing ?? 0, data.limited === true);
        break;
      case MSG.UPLOAD_PROGRESS:
        callbacks.onUploadProgress(data.speed);
        break;
      case MSG.UPLOAD_COMPLETE:
        callbacks.onUploadComplete(data.speed, data.loadedPing ?? 0, data.limited === true);
        break;
      case MSG.ERROR: {
        const err = new Error(data.message ?? 'Worker error');
        err.code = data.code;
        fail(err);
        break;
      }
      default:
        break;
    }
  };

  worker.onerror = (ev) => {
    ev?.preventDefault?.();
    if (activeWorker !== worker) return;
    fail(new Error('The test crashed unexpectedly. Please try again.'));
  };
  worker.onmessageerror = () => {
    if (activeWorker !== worker) return;
    fail(new Error('The test crashed unexpectedly. Please try again.'));
  };

  worker.postMessage({ type: MSG.START });
};

/**
 * Request a graceful abort, then terminate the worker.
 * Safe to call even when no test is in progress.
 */
export const stopSpeedTest = () => {
  clearWatchdog();
  if (!activeWorker) return;
  try {
    activeWorker.postMessage({ type: MSG.ABORT });
  } catch {
    // worker may already be dead
  }
  activeWorker.terminate();
  activeWorker = null;
};
