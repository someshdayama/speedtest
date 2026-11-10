/**
 * @file measure.js
 * Pure measurement helpers shared by the worker and its tests. No network,
 * no timers: every function here is deterministic.
 */

/**
 * Throughput in Mbps (10^6 bits per second) over the most recent half of a
 * transfer. `series` is the cumulative byte count sampled over time
 * ({ t: ms, bytes }), oldest first.
 *
 * bytes × 8 = bits; bits / ms = kbit/s; / 1000 = Mbit/s.
 */
export const windowRate = ({ series, bytes, firstByteAt, now, minWindowMs }) => {
  if (firstByteAt === null || now - firstByteAt < minWindowMs || series.length === 0) return 0;
  const from = firstByteAt + (now - firstByteAt) / 2;
  let i = 0;
  while (i < series.length - 1 && series[i + 1].t <= from) i++;
  const base = series[i];
  const dt = now - base.t;
  const moved = bytes - base.bytes;
  return dt > 0 && moved > 0 ? (moved * 8) / dt / 1000 : 0;
};

/**
 * Whether a transfer response may count as throughput. Error statuses,
 * HTML (captive portals, proxy and error pages) and responses with no
 * headers at all (status 0, blocked by CORS or the network) never count.
 */
export const isUsableResponse = (status, contentType = '') => {
  if (!(status >= 200 && status < 300)) return false;
  return !/text\/html/i.test(contentType || '');
};

/** A real Cloudflare trace body is `key=value` lines that include `h=` and `colo=`. */
export const isTraceBody = (text) => typeof text === 'string' && /^h=/m.test(text) && /^colo=/m.test(text);

/**
 * True when more requests failed or were rate-limited than completed, so
 * idle backoff time dominated the measurement window and the number may read
 * low. Occasional failures (a dropped keep-alive, one 429) are normal and do
 * not flag the run.
 */
export const wasLimited = ({ failures, completed, connections }) =>
  failures >= connections && failures > completed;

/** Median of a list of numbers (0 for an empty list). */
export const median = (values) => {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
