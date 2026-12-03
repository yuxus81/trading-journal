import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, nextCategory, normalizeStrategy, sortTimeframes, timeframeSeconds } from './strategy';

describe('timeframeSeconds', () => {
  it('reads the usual spellings', () => {
    expect(timeframeSeconds('30s')).toBe(30);
    expect(timeframeSeconds('1m')).toBe(60);
    expect(timeframeSeconds('15min')).toBe(900);
    expect(timeframeSeconds('1h')).toBe(3600);
    expect(timeframeSeconds('4H')).toBe(4 * 3600);
    expect(timeframeSeconds('H4')).toBe(4 * 3600);
    expect(timeframeSeconds('D')).toBe(86400);
    expect(timeframeSeconds('1D')).toBe(86400);
    expect(timeframeSeconds('W')).toBe(604800);
  });

  it('treats a lone capital M as month, lowercase m as minute', () => {
    expect(timeframeSeconds('M')).toBeGreaterThan(timeframeSeconds('W'));
    expect(timeframeSeconds('m')).toBe(60);
  });

  it('puts unreadable labels last', () => {
    expect(timeframeSeconds('Asia')).toBe(Infinity);
  });
});

describe('sortTimeframes', () => {
  it('orders shortest first and keeps unknown labels at the end in their order', () => {
    expect(sortTimeframes(['D', 'Asia', '5m', '1h', '30s', 'x', '2m'])).toEqual(['30s', '2m', '5m', '1h', 'D', 'Asia', 'x']);
  });
});

describe('nextCategory', () => {
  it('moves on by position', () => {
    expect(nextCategory(DEFAULT_CATEGORIES, 'context')).toBe('liquidity');
    expect(nextCategory(DEFAULT_CATEGORIES, 'liquidity')).toBe('confirmation');
    expect(nextCategory(DEFAULT_CATEGORIES, 'entry')).toBe('target');
  });

  it('stays on categories that usually repeat', () => {
    expect(nextCategory(DEFAULT_CATEGORIES, 'confirmation')).toBe('confirmation');
    expect(nextCategory(DEFAULT_CATEGORIES, 'target')).toBe('target');
  });

  it('follows a custom order and stays on the last category', () => {
    const cats = [
      { key: 'c_a', name: 'A', color: 'blue', position: 0 },
      { key: 'c_b', name: 'B', color: 'teal', position: 1 },
    ];
    expect(nextCategory(cats, 'c_a')).toBe('c_b');
    expect(nextCategory(cats, 'c_b')).toBe('c_b');
    expect(nextCategory(cats, 'gone')).toBe('gone');
  });
});

describe('normalizeStrategy', () => {
  it('accepts own category keys and drops malformed steps', () => {
    expect(
      normalizeStrategy([
        { cat: 'c_x1', name: 'Mein Block', tf: '2m' },
        { cat: '', name: 'leer' },
        { name: 'ohne cat' },
        null,
        { cat: 'liquidity', name: 'Asia High' },
      ]),
    ).toEqual([
      { cat: 'c_x1', name: 'Mein Block', tf: '2m' },
      { cat: 'liquidity', name: 'Asia High', tf: null },
    ]);
  });
});
