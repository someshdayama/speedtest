import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import App from './App';
import * as speedTestUtils from './utils/speedTest';
import { LAYOUT } from './constants';

vi.mock('./utils/speedTest', () => ({ startSpeedTest: vi.fn(), stopSpeedTest: vi.fn() }));
vi.mock('./hooks/useNetworkInfo', () => ({ default: () => ({ provider: 'Mock ISP', colo: 'BOM', loc: 'IN' }) }));

const realMatchMedia = window.matchMedia;
const setWide = (wide) => {
  window.matchMedia = (q) => ({
    matches: wide && q === LAYOUT.WIDE_NERD_QUERY,
    media: q,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {},
  });
};

const finishRun = () => {
  speedTestUtils.startSpeedTest.mockImplementation((cb) => {
    cb.onStatus('pinging'); cb.onPing(11, 0.7);
    cb.onStatus('downloading'); cb.onDownloadProgress(120); cb.onDownloadComplete(127, 20);
    cb.onStatus('uploading'); cb.onUploadProgress(110); cb.onUploadComplete(116, 0);
    cb.onStatus('finished');
  });
  fireEvent.click(screen.getByRole('button', { name: /Start speed test/i }));
  fireEvent.click(screen.getByRole('button', { name: /Nerd stats/i }));
};

describe('Nerd stats layout', () => {
  beforeEach(() => { vi.clearAllMocks(); window.localStorage.clear(); });
  afterEach(() => { window.matchMedia = realMatchMedia; });

  it('on wide / landscape windows fills both gutters beside the meter', () => {
    setWide(true);
    const { container } = render(<App />);
    finishRun();
    const screenEl = container.querySelector('.screen');
    expect(screenEl).toHaveClass('nerd-split');
    const left = screen.getByRole('region', { name: /test and latency/i });
    const right = screen.getByRole('region', { name: /transfer and device/i });
    // Side columns are siblings of the stage, not squeezed into the centre column.
    expect(left.parentElement).toBe(screenEl);
    expect(right.parentElement).toBe(screenEl);
    expect(within(left).getByText('Latency')).toBeInTheDocument();
    expect(within(right).getByText('Mock ISP')).toBeInTheDocument();
    expect(container.querySelector('.below .nerd')).toBeNull();
  });

  it('on narrow / portrait windows stays one stacked panel under the verdict', () => {
    setWide(false);
    const { container } = render(<App />);
    finishRun();
    expect(container.querySelector('.screen')).not.toHaveClass('nerd-split');
    const panel = screen.getByRole('region', { name: 'Technical details' });
    expect(panel.closest('.below')).not.toBeNull();
    expect(within(panel).getByText('Latency')).toBeInTheDocument();
    expect(within(panel).getByText('Mock ISP')).toBeInTheDocument();
  });
});
