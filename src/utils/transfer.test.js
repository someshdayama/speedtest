import { describe, it, expect, vi } from 'vitest';
import { xhrTransfer } from './transfer.js';

/** Scriptable stand-in for XMLHttpRequest. */
class FakeXHR {
  static HEADERS_RECEIVED = 2;
  static last = null;
  constructor() {
    this.readyState = 0; this.status = 0; this.headers = {}; this.response = null;
    this.upload = {}; this.aborted = false; FakeXHR.last = this;
  }
  open() { this.readyState = 1; }
  setRequestHeader() {}
  send() {}
  abort() { this.aborted = true; }
  getResponseHeader(k) { return this.headers[k.toLowerCase()] ?? null; }
  headersArrive(status, type) {
    this.status = status; this.headers['content-type'] = type; this.readyState = 2; this.onreadystatechange?.();
  }
  bodyProgress(loaded) { if (this.aborted) return; this.readyState = 3; this.onprogress?.({ loaded }); }
  uploadProgress(loaded) { this.upload.onprogress?.({ loaded }); }
  done(bytes) {
    if (this.aborted) return;
    this.readyState = 4; this.response = new ArrayBuffer(bytes); this.onload?.();
  }
}
vi.stubGlobal('XMLHttpRequest', FakeXHR);

const run = (opts) => {
  const counted = { bytes: 0 };
  const p = xhrTransfer({ method: 'GET', url: 'x', signal: new AbortController().signal, onBytes: (d) => { counted.bytes += d; }, ...opts });
  return { p, counted, xhr: FakeXHR.last };
};

describe('xhrTransfer byte counting', () => {
  it('counts a good binary download', async () => {
    const { p, counted, xhr } = run();
    xhr.headersArrive(200, 'application/octet-stream');
    xhr.bodyProgress(400_000);
    xhr.done(1_000_000);
    await expect(p).resolves.toBeUndefined();
    expect(counted.bytes).toBe(1_000_000);
  });

  it('never counts an error page (429) or an HTML page served with 200', async () => {
    for (const [status, type] of [[429, 'text/plain'], [503, 'application/octet-stream'], [200, 'text/html; charset=UTF-8']]) {
      const { p, counted, xhr } = run();
      xhr.headersArrive(status, type);
      xhr.bodyProgress(5_000);
      xhr.done(5_000);
      await expect(p).rejects.toThrow();
      expect(counted.bytes).toBe(0);
      expect(xhr.aborted).toBe(true);
    }
  });

  it('rejects an empty 200 download without counting anything', async () => {
    const { p, counted, xhr } = run();
    xhr.headersArrive(200, 'application/octet-stream');
    xhr.done(0);
    await expect(p).rejects.toThrow(/Empty/);
    expect(counted.bytes).toBe(0);
  });

  it('keeps upload bytes that were sent even if the server then refuses the request', async () => {
    const body = new Uint8Array(8 * 1024 * 1024);
    const { p, counted, xhr } = run({ method: 'POST', body });
    xhr.uploadProgress(3_000_000);
    xhr.uploadProgress(body.byteLength);
    xhr.headersArrive(429, 'text/plain');
    await expect(p).rejects.toThrow(/429/);
    expect(counted.bytes).toBe(body.byteLength);
  });

  it('credits the full upload body on success', async () => {
    const body = new Uint8Array(1024 * 1024);
    const { p, counted, xhr } = run({ method: 'POST', body });
    xhr.uploadProgress(500_000);
    xhr.headersArrive(200, 'text/plain;charset=UTF-8');
    xhr.done(0);
    await expect(p).resolves.toBeUndefined();
    expect(counted.bytes).toBe(body.byteLength);
  });
});
