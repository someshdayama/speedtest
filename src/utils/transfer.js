/**
 * @file transfer.js
 * One XHR transfer with honest byte counting, used by the measurement worker.
 */

import { isUsableResponse } from './measure.js';

const abortError = () => {
  const err = new Error('Test aborted');
  err.name = 'AbortError';
  return err;
};

/**
 * One XHR transfer. Reports byte deltas from progress events (download:
 * response bytes received; upload: request bytes sent).
 * @param {{ method: 'GET'|'POST', url: string, body?: Uint8Array, signal: AbortSignal,
 *           onBytes: (delta: number) => void }} opts
 */
export const xhrTransfer = ({ method, url, body, signal, onBytes, timeoutMs = 15_000 }) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const target = body ? xhr.upload : xhr;
    let reported = 0;

    let rejected = false;
    const credit = (loaded) => {
      if (rejected) return;
      if (loaded > reported) {
        onBytes(loaded - reported);
        reported = loaded;
      }
    };
    let settled = false;
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      fn(arg);
    };
    // Stop crediting this request; bytes already sent (upload) stay counted.
    const refuse = (message) => {
      rejected = true;
      try { xhr.abort(); } catch { /* already done */ }
      finish(reject, new Error(message));
    };
    const onAbort = () => {
      xhr.abort();
      finish(reject, abortError());
    };

    if (signal.aborted) {
      reject(abortError());
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });

    // Gate on the headers before any download body byte is credited.
    xhr.onreadystatechange = () => {
      if (xhr.readyState === XMLHttpRequest.HEADERS_RECEIVED
        && !isUsableResponse(xhr.status, xhr.getResponseHeader('Content-Type'))) {
        refuse(`HTTP ${xhr.status}`);
      }
    };
    target.onprogress = (ev) => {
      if (!body && xhr.readyState < XMLHttpRequest.HEADERS_RECEIVED) return;
      credit(ev.loaded);
    };
    xhr.onload = () => {
      if (!isUsableResponse(xhr.status, xhr.getResponseHeader('Content-Type'))) {
        refuse(`HTTP ${xhr.status}`);
        return;
      }
      const received = xhr.response?.byteLength ?? 0;
      if (!body && received === 0) {
        refuse('Empty response');
        return;
      }
      // Progress events may stop short of the total; the transfer is complete.
      credit(body ? body.byteLength : Math.max(reported, received));
      finish(resolve);
    };
    xhr.onerror = () => finish(reject, new Error('Network error'));
    xhr.ontimeout = () => finish(reject, new Error('Timeout'));

    xhr.open(method, url);
    xhr.responseType = 'arraybuffer';
    xhr.timeout = timeoutMs;
    if (body) xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.send(body ?? null);
  });
