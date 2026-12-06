import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useSpeedTest, { calcStability } from './useSpeedTest';
import { STORAGE } from '../constants.js';

describe('useSpeedTest helper functions', () => {
  describe('calcStability', () => {
    it('should return 0 for insufficient samples (less than 3)', () => {
      expect(calcStability([])).toBe(0);
      expect(calcStability([{ speed: 50 }, { speed: 55 }])).toBe(0);
    });

    it('should calculate stability correctly for highly stable samples', () => {
      const stableSamples = [
        { speed: 100 },
        { speed: 100 },
        { speed: 100 },
      ];
      expect(calcStability(stableSamples)).toBe(100);
    });

    it('should calculate a lower stability for highly volatile samples', () => {
      const volatileSamples = [
        { speed: 10 },
        { speed: 100 },
        { speed: 10 },
      ];
      expect(calcStability(volatileSamples)).toBe(50);
    });

    it('should filter out invalid or non-numeric speed values', () => {
      const mixedSamples = [
        { speed: 100 },
        { speed: null },
        { speed: 100 },
        { speed: 'invalid' },
        { speed: 100 },
      ];
      expect(calcStability(mixedSamples)).toBe(100);
    });
  });
});

describe('useSpeedTest history persistence', () => {
  const run = {
    date: '2026-01-01T00:00:00.000Z', download: 90, upload: 20, ping: 10, jitter: 1,
    loadedPing: 20, dlStability: 90, ulStability: 90, dlData: [], ulData: [], provider: 'Test ISP',
  };

  beforeEach(() => localStorage.clear());

  it('loads saved runs and leaves storage alone until something changes', () => {
    localStorage.setItem(STORAGE.HISTORY, JSON.stringify([run]));
    const { result } = renderHook(() => useSpeedTest());
    expect(result.current.history).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(STORAGE.HISTORY))).toEqual([run]);
  });

  it('removes the saved history when it is cleared', () => {
    localStorage.setItem(STORAGE.HISTORY, JSON.stringify([run]));
    const { result } = renderHook(() => useSpeedTest());
    act(() => result.current.clearHistory());
    expect(result.current.history).toEqual([]);
    expect(localStorage.getItem(STORAGE.HISTORY)).toBeNull();
  });
});
