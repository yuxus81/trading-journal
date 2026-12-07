import { describe, expect, it } from 'vitest';
import { categoryLabel, isContextStep, normalizeStrategy, stepColor, stepKey } from './strategy';

describe('normalizeStrategy', () => {
  it('keeps free-typed blocks with their own category and colour', () => {
    expect(
      normalizeStrategy([
        { cat: 'Liquidity', name: 'Asia High', tf: '', color: 'amber' },
        { cat: '', name: 'Entry', tf: '1m', color: 'blue' },
        { cat: 'Liquidity', name: '   ' },
        { name: 'ohne cat' },
        null,
      ]),
    ).toEqual([
      { cat: 'Liquidity', name: 'Asia High', tf: null, color: 'amber' },
      { cat: '', name: 'Entry', tf: '1m', color: 'blue' },
      { cat: '', name: 'ohne cat', tf: null, color: null },
    ]);
  });
});

describe('legacy steps (before the 2026-12-07 migration)', () => {
  it('shows the old category key as its German name and colour', () => {
    const old = { cat: 'liquidity', name: 'PDH', tf: null, color: null };
    expect(categoryLabel(old)).toBe('Liquidität');
    expect(stepColor(old)).toBe('amber');
  });

  it('leaves a typed category alone even if it matches an old key', () => {
    const typed = { cat: 'liquidity', name: 'PDH', tf: null, color: 'red' };
    expect(categoryLabel(typed)).toBe('liquidity');
    expect(stepColor(typed)).toBe('red');
  });

  it('falls back to gray for unknown blocks without colour', () => {
    expect(stepColor({ cat: 'c_x1', name: 'X', color: null })).toBe('gray');
  });
});

describe('stepKey', () => {
  it('counts hand-typed spellings of one block as the same block', () => {
    const a = { cat: 'Liquidity', name: 'Asia  High', tf: null, color: 'amber' };
    const b = { cat: ' liquidity', name: 'asia high', tf: null, color: 'pink' };
    expect(stepKey(a)).toBe(stepKey(b));
  });

  it('keeps timeframes apart', () => {
    expect(stepKey({ cat: 'Confirmation', name: 'FVG', tf: '5m' })).not.toBe(
      stepKey({ cat: 'Confirmation', name: 'FVG', tf: '1m' }),
    );
  });
});

describe('isContextStep', () => {
  it('recognises context in English and German', () => {
    expect(isContextStep({ cat: 'Context', name: 'Bias', color: 'gray' })).toBe(true);
    expect(isContextStep({ cat: 'Kontext', name: 'Bias', color: 'gray' })).toBe(true);
    expect(isContextStep({ cat: 'context', name: 'Bias', color: null })).toBe(true);
    expect(isContextStep({ cat: 'Liquidity', name: 'PDH', color: 'amber' })).toBe(false);
  });
});
