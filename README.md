# Velocity

[![CI](https://github.com/someshdayama/speedtest/actions/workflows/ci.yml/badge.svg)](https://github.com/someshdayama/speedtest/actions/workflows/ci.yml)

**A one-screen, one-button internet speed test that runs entirely in the browser.** It measures download, upload, ping, jitter and loaded ping (latency while the line is busy — a rough bufferbloat check). No account, no ads, no tracking. Results stay on the device.

**Live:** <https://velocity-speedtest.netlify.app>

## Tech stack

React 19, Vite 7, a Web Worker measurement engine, `vite-plugin-pwa` (Workbox). The only runtime dependencies are `react` and `react-dom`. Vitest + Testing Library (62 tests). GitHub Actions runs lint, test and build.

## How it measures

All measurement runs in a Web Worker against Cloudflare's public speed endpoints, so the UI thread stays smooth.

| Step | What happens |
| --- | --- |
| Ping & jitter | 12 small requests to `cloudflare.com/cdn-cgi/trace`; the first 2 successful ones open the connection and are discarded. Ping is the **median** time to response headers. Jitter is the mean change between consecutive samples. If that host is blocked or intercepted (e.g. a Wi-Fi sign-in page), it falls back to `speed.cloudflare.com/__down?bytes=0`. |
| Download | 6 parallel XHR loops (6 TCP connections; the endpoint is HTTP/1.1) fetch `speed.cloudflare.com/__down`, each stepping up 1 → 5 → 10 → 25 MB per request and down a step after a failure. Byte totals are sampled every 100 ms. |
| Upload | 6 parallel XHR loops POST 256 KB → 1 → 2 → 4 → 8 MB to `speed.cloudflare.com/__up` (the server discards the body). |
| Loaded ping | `cloudflare.com/cdn-cgi/trace` is polled every 500 ms during the download phase (median). It is skipped when ping had to use the fallback host, since probes there would queue behind the transfer connections. |
| Result | Mbps = bits moved over the **most recent half** of the phase ÷ that time (10^6 bits/s, payload only), so ramp-up is discarded. A phase ends early after 6 s once the last 2 s of readings are within 5 %, and stops at 12 s at most. The live needle uses the same formula. |

A download body only counts if the response is 2xx and not HTML: status and Content-Type are checked when headers arrive, before any byte is credited, so error and captive-portal pages never count as speed. Upload bytes count as they are sent, and stay counted even if the server then refuses the request, because they really crossed the line. Failed requests back off (capped exponential) and step down in size; if at least 6 requests failed and more failed than completed, the result shows an amber note that it may read low. A phase that measures nothing fails with a clear message. If the worker goes silent for 40 s, the run ends with an error instead of spinning. Cancel, going offline, the page going to the background (where browsers throttle it) or closing the page aborts every in-flight request and timer. Packet loss isn't shown because browsers can't measure it.

The gauge uses a fixed scale: 0, 5, 10, 25, 50, 100, 150, 200 Mbps. If a line is faster than 200 Mbps, only the last label moves (250, 300, 400 … 10 000).

## What it does

- History of the last 50 runs, saved in `localStorage`. Corrupt or unavailable storage is handled safely. Each run has a full report and a "Copy results" option.
- Nerd stats: endpoints, Cloudflare edge, protocol, streams, timings, sample counts and data used. On wide landscape windows (≥ 1200 px) they fill the space either side of the meter; on phones they stack under the result. Anything unknown is left out or marked as such.
- Responsive layout. On phones the button sits at the bottom, within thumb reach. On desktop the meter, results and button form one centred group.
- Installable PWA with an offline shell. A new version is applied only while idle, or when you tap "reload" after a test. It never interrupts a run.
- Accessible: phase and result are announced to screen readers; full keyboard use with visible focus (**Space** or **Enter** starts, **Esc** cancels); the history sheet is a proper dialog; text contrast meets WCAG AA; reduced motion is respected.

## Architecture

```
src/
  App.jsx                    screen layout, live region, update handling
  components/                Meter, RingGauge, HistorySheet, NerdPanel, Trace, ErrorBoundary
  hooks/useSpeedTest.js      test state machine (reducer) + offline handling
  utils/speedTest.worker.js  the measurement engine (Web Worker)
  utils/history.js           safe localStorage persistence
  constants.js               endpoints, timings, gauge geometry
public/                      icons, OG image, self-hosted Inter font, robots.txt
netlify.toml                 security headers, caching, SPA fallback
```

## Run locally

Requires Node 20+.

```bash
npm ci
npm run dev       # http://localhost:5173
npm run lint
npm test          # Vitest (jsdom)
npm run build     # production build into dist/
npm run preview   # serve dist/ on http://localhost:4173
```

Hosted on Netlify. `netlify.toml` restricts `connect-src` to Cloudflare and ipinfo.io (ISP name), sets security headers, long-lived caching for hashed assets, and `no-cache` for `index.html`, `sw.js` and the manifest. If you add a new external endpoint, add it to `connect-src` or the CSP will block it.
