import { describe, it, expect } from 'vitest';
import { windowRate, isUsableResponse, isTraceBody, wasLimited, median } from './measure.js';

describe('windowRate (Mbps = 10^6 bits/s over the latest half of the transfer)', () => {
  it('converts bytes per ms to decimal megabits per second', () => {
    // 1,250,000 bytes in the last 1000 ms = 10,000,000 bits/s = 10 Mbps.
    const series = [{ t: 0, bytes: 0 }, { t: 1000, bytes: 1_250_000 }];
    expect(windowRate({ series, bytes: 2_500_000, firstByteAt: 0, now: 2000, minWindowMs: 600 })).toBeCloseTo(10, 6);
  });

  it('ignores the ramp-up half of the transfer', () => {
    // Slow first second (1 Mbps), fast second second (100 Mbps): only the fast half counts.
    const series = [{ t: 0, bytes: 0 }, { t: 1000, bytes: 125_000 }];
    expect(windowRate({ series, bytes: 125_000 + 12_500_000, firstByteAt: 0, now: 2000, minWindowMs: 600 })).toBeCloseTo(100, 6);
  });

  it('reports nothing before the minimum window or before the first byte', () => {
    expect(windowRate({ series: [{ t: 0, bytes: 0 }], bytes: 1e6, firstByteAt: 0, now: 500, minWindowMs: 600 })).toBe(0);
    expect(windowRate({ series: [], bytes: 0, firstByteAt: null, now: 5000, minWindowMs: 600 })).toBe(0);
  });

  it('never goes negative when rejected bytes are taken back', () => {
    const series = [{ t: 0, bytes: 0 }, { t: 1000, bytes: 4e6 }];
    expect(windowRate({ series, bytes: 1e6, firstByteAt: 0, now: 2000, minWindowMs: 600 })).toBe(0);
  });
});

describe('isUsableResponse', () => {
  it('accepts 2xx binary or text responses', () => {
    expect(isUsableResponse(200, 'application/octet-stream')).toBe(true);
    expect(isUsableResponse(200, 'text/plain;charset=UTF-8')).toBe(true);
    expect(isUsableResponse(204, null)).toBe(true);
  });
  it('rejects errors, rate limits, blocked requests and HTML pages', () => {
    expect(isUsableResponse(429, 'text/plain')).toBe(false);
    expect(isUsableResponse(503, 'application/octet-stream')).toBe(false);
    expect(isUsableResponse(0, '')).toBe(false);
    expect(isUsableResponse(200, 'text/html; charset=UTF-8')).toBe(false);
  });
});

describe('isTraceBody', () => {
  it('recognises a Cloudflare trace and rejects portal pages', () => {
    expect(isTraceBody('fl=1\nh=cloudflare.com\nip=1.2.3.4\ncolo=BOM\nhttp=http/2\n')).toBe(true);
    expect(isTraceBody('<html><body>Please sign in to Wi-Fi</body></html>')).toBe(false);
    expect(isTraceBody('')).toBe(false);
  });
});

describe('wasLimited', () => {
  it('flags runs where failures sat inside the window', () => {
    expect(wasLimited({ failures: 0, completed: 20, connections: 4 })).toBe(false);
    expect(wasLimited({ failures: 2, completed: 20, connections: 4 })).toBe(false);
    expect(wasLimited({ failures: 8, completed: 30, connections: 4 })).toBe(false);
    expect(wasLimited({ failures: 3, completed: 2, connections: 4 })).toBe(false);
    expect(wasLimited({ failures: 12, completed: 5, connections: 4 })).toBe(true);
  });
});

describe('median', () => {
  it('handles odd, even and empty lists', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe('engine configuration', async () => {
  const { TEST } = await import('../constants.js');
  it('fills fast lines: 6 connections, 25 MB download and 8 MB upload top steps, small warm-up steps first', () => {
    expect(TEST.CONNECTIONS).toBe(6);
    expect(TEST.DOWNLOAD_SIZES).toEqual([1_000_000, 5_000_000, 10_000_000, 25_000_000]);
    expect(TEST.UPLOAD_SIZES).toEqual([256 * 1024, 1024 * 1024, 2 * 1024 * 1024, 4 * 1024 * 1024, 8 * 1024 * 1024]);
  });
});
