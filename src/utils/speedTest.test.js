import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MSG, STATUS, TIMEOUTS } from '../constants.js';

const workers = [];
vi.mock('./speedTest.worker.js?worker&inline', () => ({
  default: class FakeWorker {
    constructor() { this.sent = []; this.terminated = false; workers.push(this); }
    postMessage(m) { this.sent.push(m); }
    terminate() { this.terminated = true; }
    emit(data) { this.onmessage?.({ data }); }
  },
}));

const { startSpeedTest, stopSpeedTest } = await import('./speedTest.js');

const callbacks = () => ({
  onStatus: vi.fn(), onPing: vi.fn(), onDownloadProgress: vi.fn(), onDownloadComplete: vi.fn(),
  onUploadProgress: vi.fn(), onUploadComplete: vi.fn(), onError: vi.fn(),
});

describe('speedTest main-thread driver', () => {
  beforeEach(() => { vi.useFakeTimers(); workers.length = 0; });
  afterEach(() => { stopSpeedTest(); vi.useRealTimers(); });

  it('fails with a clear message when the worker goes silent', () => {
    const cb = callbacks();
    startSpeedTest(cb);
    workers[0].emit({ type: MSG.STATUS, message: STATUS.PINGING });
    vi.advanceTimersByTime(TIMEOUTS.WATCHDOG - 1);
    expect(cb.onError).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(cb.onError).toHaveBeenCalledTimes(1);
    expect(cb.onError.mock.calls[0][0].message).toMatch(/stopped responding/);
  });

  it('progress messages keep the run alive, and a finished run never times out', () => {
    const cb = callbacks();
    startSpeedTest(cb);
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(TIMEOUTS.WATCHDOG - 1000);
      workers[0].emit({ type: MSG.DOWNLOAD_PROGRESS, speed: 50 });
    }
    workers[0].emit({ type: MSG.UPLOAD_COMPLETE, speed: 10, loadedPing: 0, limited: true });
    workers[0].emit({ type: MSG.STATUS, message: STATUS.FINISHED });
    vi.advanceTimersByTime(TIMEOUTS.WATCHDOG * 3);
    expect(cb.onError).not.toHaveBeenCalled();
    expect(cb.onUploadComplete).toHaveBeenCalledWith(10, 0, true);
    expect(cb.onStatus).toHaveBeenLastCalledWith(STATUS.FINISHED);
  });

  it('reports a worker crash once and ignores a stale worker', () => {
    const cb = callbacks();
    startSpeedTest(cb);
    const first = workers[0];
    first.onerror?.({ preventDefault() {} });
    first.emit({ type: MSG.ERROR, message: 'late' });
    expect(cb.onError).toHaveBeenCalledTimes(1);
    expect(cb.onError.mock.calls[0][0].message).toMatch(/crashed/);

    const cb2 = callbacks();
    startSpeedTest(cb2);
    expect(first.terminated).toBe(true);
    first.emit({ type: MSG.DOWNLOAD_PROGRESS, speed: 999 });
    expect(cb2.onDownloadProgress).not.toHaveBeenCalled();
  });
});
